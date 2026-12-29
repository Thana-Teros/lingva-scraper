/** Node-only helpers for the self-hosted Lingva application. */
import { spawn, execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import axios from "axios";
import cheerio from "cheerio";
import { detectAll } from "tinyld";
import { getTranslation } from "./index";
import { getAudio as legacyAudio } from "./audio";
import { isValidCode, LangCode, LanguageType, languageList } from "./utils/language";
import { TranslationInfo } from "./utils/interfaces";
import { TranslationResult, translationProvider } from "./providers";

const exec = promisify(execFile);
const userAgent = "Lingva-Translate/0.3 (https://github.com/Thana-Teros/lingva-translate)";
const license = "https://creativecommons.org/licenses/by-sa/4.0/";
const audioMode = () => process.env.LINGVA_AUDIO_MODE || (process.env.LINGVA_ENABLE_LEGACY_AUDIO === "true" ? "legacy" : "local");

const dictionaryMode = () => process.env.LINGVA_DICTIONARY_MODE || "off";
const lookupCode = (code: LangCode) => code === "zh_HANT" ? "zh" : code;
const voiceCode = (code: LangCode) => code === "zh" || code === "zh_HANT" ? "cmn" : code;

const runProcess = (program: string, args: string[], input: Buffer, maxBytes: number): Promise<Buffer | null> => new Promise(resolve => {
    const child = spawn(program, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const chunks: Buffer[] = [];
    let size = 0;
    let failed = false;
    const timeout = setTimeout(() => { failed = true; child.kill(); }, 15000);
    child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) { failed = true; child.kill(); }
        else chunks.push(chunk);
    });
    child.stderr.resume();
    child.stdin.on("error", () => { failed = true; });
    child.on("error", () => { failed = true; });
    child.on("close", code => {
        clearTimeout(timeout);
        resolve(!failed && code === 0 && size > 0 ? Buffer.concat(chunks) : null);
    });
    child.stdin.end(input);
});

const speechText = (text: string) => {
    const characters = Array.from(text.trim());
    const limited = characters.slice(0, 200).join("");
    const lastSpace = limited.lastIndexOf(" ");
    return characters.length > 200 && lastSpace > 0 ? limited.slice(0, lastSpace) : limited;
};

/** Generate compressed speech locally, without sending the text to a remote API. */
export const getPronunciationAudio = async (lang: LangCode<"target">, text: string, isSlow = false): Promise<number[] | null> => {
    if (!isValidCode(lang, LanguageType.TARGET) || !text.trim() || audioMode() === "off") return null;
    if (audioMode() === "legacy") return legacyAudio(lang, text, isSlow);
    if (audioMode() !== "local") return null;

    const wav = await runProcess("espeak-ng", ["--stdout", "--stdin", "-v", voiceCode(lang), "-s", isSlow ? "105" : "160"], Buffer.from(speechText(text)), 2 * 1024 * 1024);
    if (!wav || wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") return null;
    // eSpeak's streaming WAV header uses placeholder lengths; normalize the
    // standard PCM header before encoding or returning it to the browser.
    if (wav.toString("ascii", 36, 40) === "data") {
        wav.writeUInt32LE(wav.length - 8, 4);
        wav.writeUInt32LE(wav.length - 44, 40);
    }
    const standardPcm = wav.toString("ascii", 36, 40) === "data" && wav.readUInt16LE(20) === 1 && wav.readUInt16LE(22) === 1 && wav.readUInt16LE(34) === 16;
    const mp3 = standardPcm
        ? await runProcess("lame", ["--quiet", "-r", "-s", String(wav.readUInt32LE(24) / 1000), "--bitwidth", "16", "-m", "m", "-b", "48", "-", "-"], wav.subarray(44), 512 * 1024)
        : await runProcess("lame", ["--quiet", "-m", "m", "-b", "48", "-", "-"], wav, 512 * 1024);
    return Array.from(mp3 ?? wav);
};

const dictionaryWord = (query: string) => {
    const word = query.trim().normalize("NFC");
    return Array.from(word).length <= 64 && /^[\p{L}\p{M}\p{N}]+(?:[\p{L}\p{M}\p{N}'’ -]*[\p{L}\p{M}\p{N}])?$/u.test(word) && word.split(/ +/).length <= 3 ? word : undefined;
};

const pronunciation = async (lang: LangCode, query: string) => {
    if (lang === "auto" || !dictionaryWord(query) || audioMode() !== "local") return undefined;
    const result = await runProcess("espeak-ng", ["-q", "--ipa", "--stdin", "-v", voiceCode(lang)], Buffer.from(query), 4096);
    return result?.toString("utf8").trim() || undefined;
};

interface DictionaryDetails {
    definitions: TranslationInfo["definitions"];
    examples: string[];
    similar: string[];
    extraTranslations: TranslationInfo["extraTranslations"];
    ipa?: string;
    dictionary: NonNullable<TranslationInfo["dictionary"]>;
}

const unique = (items: string[], limit = 24) => Array.from(new Set(items.filter(Boolean))).slice(0, limit);
const cleanHtml = (value: unknown) => {
    if (typeof value !== "string") return "";
    const $ = cheerio.load(value);
    $("script,style,.maintenance-line").remove();
    return $.root().text().replace(/\s+/g, " ").trim().slice(0, 1200);
};

interface LocalEntry {
    pos: string;
    senses: { glosses: string[]; examples: string[]; synonyms: string[] }[];
    synonyms: string[];
    ipa: string[];
    translations: { code: string; word: string; sense: string }[];
}

const localDictionary = async (source: LangCode, target: LangCode, word: string): Promise<DictionaryDetails | null> => {
    const dir = process.env.LINGVA_DICTIONARY_DIR || "/home/libretranslate/.local/share/lingva-dictionaries";
    const script = path.join(__dirname, "../scripts/dictionary.py");
    const { stdout } = await exec("python3", [script, "lookup", dir, lookupCode(source), word], { timeout: 3000, maxBuffer: 1024 * 1024 });
    const result: { edition: string; entries: LocalEntry[] } | null = JSON.parse(stdout);
    if (!result?.entries.length) return null;
    const definitions = result.entries.map(entry => ({
        type: entry.pos,
        list: entry.senses.map(sense => ({ definition: sense.glosses.join("; "), example: sense.examples[0] || "", synonyms: unique([...sense.synonyms, ...entry.synonyms]) }))
    }));
    const extraTranslations = result.entries.map(entry => ({
        type: entry.pos,
        list: entry.translations.filter(item => item.code === lookupCode(target)).slice(0, 20).map(item => ({ word: item.word, frequency: 0, meanings: item.sense ? [item.sense] : [] }))
    })).filter(group => group.list.length);
    return {
        definitions,
        examples: unique(result.entries.flatMap(entry => entry.senses.flatMap(sense => sense.examples))),
        similar: unique(result.entries.flatMap(entry => [...entry.synonyms, ...entry.senses.flatMap(sense => sense.synonyms)])),
        extraTranslations,
        ipa: result.entries.flatMap(entry => entry.ipa)[0],
        dictionary: { provider: "local", source: `https://${result.edition}.wiktionary.org/wiki/${encodeURIComponent(word)}`, license, language: result.edition === "simple" ? "Simple English" : languageList.all[source] }
    };
};

const wikiCache = new Map<string, { expires: number; result: DictionaryDetails | null }>();

const wiktionaryDictionary = async (source: LangCode, target: LangCode, word: string): Promise<DictionaryDetails | null> => {
    const code = lookupCode(source);
    const cacheKey = `${code}/${lookupCode(target)}/${word}`;
    const cached = wikiCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.result;
    const options = { headers: { "User-Agent": userAgent }, timeout: 12000, maxContentLength: 5 * 1024 * 1024 };
    const [definitionResponse, pageResponse] = await Promise.allSettled([
        axios.get(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`, options),
        axios.get("https://en.wiktionary.org/w/api.php", { ...options, params: { action: "parse", page: word, prop: "text", redirects: 1, format: "json", formatversion: 2 } })
    ]);

    const records = definitionResponse.status === "fulfilled" ? definitionResponse.value.data?.[code] : undefined;
    if (!Array.isArray(records) || !records.length) return null;
    const synonyms = new Map<string, string[]>();
    const extraTranslations: TranslationInfo["extraTranslations"] = [];
    let ipa: string | undefined;

    if (pageResponse.status === "fulfilled" && typeof pageResponse.value.data?.parse?.text === "string") {
        const $ = cheerio.load(pageResponse.value.data.parse.text);
        const language = code === "zh" ? "Chinese" : languageList.all[source];
        let inLanguage = false;
        let partOfSpeech = "word";
        let section = "";
        const types = records.map(record => String(record.partOfSpeech).toLowerCase());
        $(".mw-parser-output").children().each((_, item) => {
            const node = $(item);
            const heading = node.is("h2,h3,h4,h5,h6") ? node : node.find("h2,h3,h4,h5,h6").first();
            if (heading.length) {
                const name = heading.text().trim();
                if (heading.is("h2")) {
                    inLanguage = name === language;
                    partOfSpeech = "word";
                }
                section = name.toLowerCase();
                if (types.includes(section)) partOfSpeech = section;
                return;
            }
            if (!inLanguage) return;
            if (!ipa && section.startsWith("pronunciation")) ipa = node.find(".IPA").first().text().trim() || undefined;
            const list = node.find(`.nyms.synonym [lang="${code}"]`);
            const sectionList = section === "synonyms" ? node.find(`[lang="${code}"]`) : list;
            const words = sectionList.map((_, term) => $(term).text().trim()).get();
            if (words.length) synonyms.set(partOfSpeech, unique([...(synonyms.get(partOfSpeech) || []), ...words]));
            if (section === "translations" && node.hasClass("NavFrame")) {
                const meaning = node.find(".NavHead").first().text().trim().slice(0, 300);
                const entries = unique(node.find(`.translations [lang="${lookupCode(target)}"]`).map((_, term) => $(term).text().trim()).get(), 20);
                if (entries.length) extraTranslations.push({ type: partOfSpeech, list: entries.map(value => ({ word: value, frequency: 0, meanings: meaning ? [meaning] : [] })) });
            }
        });
    }

    const examples: string[] = [];
    const definitions: TranslationInfo["definitions"] = records.slice(0, 12).map(record => ({
        type: String(record.partOfSpeech || "word"),
        list: (Array.isArray(record.definitions) ? record.definitions : []).slice(0, 12).map((definition: any) => {
            const items = unique((Array.isArray(definition.examples) ? definition.examples : []).map(cleanHtml));
            examples.push(...items);
            return { definition: cleanHtml(definition.definition), example: items[0] || "", synonyms: synonyms.get(String(record.partOfSpeech).toLowerCase()) || [] };
        }).filter((item: { definition: string }) => item.definition)
    })).filter(group => group.list.length);
    const result: DictionaryDetails = { definitions, examples: unique(examples), similar: unique(Array.from(synonyms.values()).flat()), extraTranslations: extraTranslations.slice(0, 12), ipa, dictionary: { provider: "wiktionary", source: `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}`, license, language: "English" } };
    if (wikiCache.size >= 256) wikiCache.delete(wikiCache.keys().next().value);
    wikiCache.set(cacheKey, { expires: Date.now() + (pageResponse.status === "fulfilled" ? 300000 : 5000), result });
    return result;
};

/** Shared detection for interactive text and file translations. */
export const getTranslationWithDetection = async (source: LangCode<"source">, target: LangCode<"target">, query: string,
    provider = translationProvider()): Promise<TranslationResult> => {
    // TinyLD has an independent, offline language table. For an unambiguous
    // exact phrase match, it can avoid a restricted or mistaken native result.
    // Ambiguous or low-scoring guesses are left to LibreTranslate's detector.
    const guesses = source === "auto" && provider === "libretranslate" ? detectAll(query) : [];
    const certain = guesses.length === 1 && guesses[0].accuracy === 1 && isValidCode(guesses[0].lang, LanguageType.SOURCE)
        ? guesses[0].lang : undefined;
    const result = await getTranslation(certain ?? source, target, query, provider);
    if (certain && result.info) result.info.detectedSource = certain;
    return result;
};

/** Enrich an existing translation without making a second translation request. */
export const enrichTranslation = async (source: LangCode<"source">, target: LangCode<"target">, query: string,
    result: TranslationResult): Promise<TranslationResult> => {
    const detected = source === "auto" ? result.info?.detectedSource : source;
    const word = dictionaryWord(query);
    const mode = dictionaryMode();
    const lookup = word && detected && detected !== "auto" && (mode === "local" || mode === "wiktionary")
        ? (mode === "local" ? localDictionary(detected, target, word) : wiktionaryDictionary(detected, target, word)).catch(() => null)
        : Promise.resolve(null);
    const [details, sourceIpa, targetIpa] = await Promise.all([
        lookup,
        detected ? pronunciation(detected, query) : undefined,
        pronunciation(target, result.translation)
    ]);
    const info: TranslationInfo = result.info ?? { pronunciation: {}, definitions: [], examples: [], similar: [], extraTranslations: [] };
    return { translation: result.translation, info: {
        ...info,
        ...(details ? {
            definitions: details.definitions.length ? details.definitions : info.definitions,
            examples: details.examples.length ? details.examples : info.examples,
            similar: details.similar.length ? details.similar : info.similar,
            extraTranslations: details.extraTranslations.length ? details.extraTranslations : info.extraTranslations,
            dictionary: details.dictionary
        } : {}),
        pronunciation: {
            ...(details?.ipa || info.pronunciation.query || sourceIpa ? { query: details?.ipa || info.pronunciation.query || sourceIpa } : {}),
            ...(info.pronunciation.translation || targetIpa ? { translation: info.pronunciation.translation || targetIpa } : {})
        }
    } };
};

/** Retrieve provider translation plus independently sourced dictionary and IPA data. */
export const getEnrichedTranslation = async (source: LangCode<"source">, target: LangCode<"target">, query: string,
    provider = translationProvider()): Promise<TranslationResult> =>
    enrichTranslation(source, target, query, await getTranslationWithDetection(source, target, query, provider));
