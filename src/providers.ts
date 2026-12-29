import axios from "axios";
import { isValidCode, LangCode, LanguageType, languageList, mapGoogleCode, replaceExceptedCode } from "./utils/language";
import { TranslationInfo } from "./utils/interfaces";

export interface TranslationResult {
    translation: string;
    info: TranslationInfo | null;
}

export class TranslationProviderError extends Error {
    constructor(message: string, readonly status?: number) {
        super(message);
        this.name = "TranslationProviderError";
    }
}

export const translationProvider = () => process.env.LINGVA_TRANSLATION_PROVIDER || "google-scraper";

const libreUrl = () => (process.env.LINGVA_LIBRETRANSLATE_URL || "http://127.0.0.1:5000").replace(/\/+$/, "");

const toLibreCode = (code: string) => code === "zh_HANT" ? "zt" : code;
const fromProviderCode = (code: string) => ({ "zh-CN": "zh", "zh-TW": "zh_HANT", "zh-Hans": "zh", "zh-Hant": "zh_HANT", "zh-hans": "zh", "zh-hant": "zh_HANT", zt: "zh_HANT", iw: "he", jw: "jv" }[code] || code);

const makeInfo = (source: LangCode<"source">, detected?: string): TranslationInfo => {
    const mapped = detected && fromProviderCode(detected);
    const detectedSource = isValidCode(mapped) ? replaceExceptedCode(LanguageType.SOURCE, mapped) : undefined;
    return {
        ...(source === "auto" && isValidCode(detectedSource, LanguageType.SOURCE) ? { detectedSource } : {}),
        pronunciation: {}, definitions: [], examples: [], similar: [], extraTranslations: []
    };
};

const providerFailure = (error: unknown): never => {
    if (error instanceof TranslationProviderError) throw error;
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 429) throw new TranslationProviderError("Translation provider rate limit exceeded. Try again later.");
    if (status === 401 || status === 403) throw new TranslationProviderError("Translation provider credentials or quota are invalid. Check the server configuration.");
    if (status === 400) throw new TranslationProviderError("Translation provider rejected this language pair or text.");
    throw new TranslationProviderError("Translation provider is unavailable. Try again later.");
};

export const getConfiguredTranslation = async (
    source: LangCode<"source">,
    target: LangCode<"target">,
    query: string,
    provider = translationProvider()
): Promise<TranslationResult> => {
    try {
        let translation: unknown;
        let detected: string | undefined;

        if (provider === "google-cloud") {
            const apiKey = process.env.LINGVA_GOOGLE_API_KEY;
            if (!apiKey) throw new TranslationProviderError("Google Cloud Translation API key is missing.");
            const { data } = await axios.post(
                "https://translation.googleapis.com/language/translate/v2",
                { q: query, target: mapGoogleCode(target), format: "text", ...(source !== "auto" ? { source: mapGoogleCode(source) } : {}) },
                { headers: { "X-Goog-Api-Key": apiKey }, timeout: 15000, maxRedirects: 0 }
            );
            translation = data?.data?.translations?.[0]?.translatedText;
            detected = data?.data?.translations?.[0]?.detectedSourceLanguage;
        } else if (provider === "libretranslate") {
            const languages = await getAvailableLanguages(provider);
            if (!languages.source[source] || !languages.target[target])
                throw new TranslationProviderError("The selected LibreTranslate language is not installed. Download its translation models first.");
            const { data } = await axios.post(`${libreUrl()}/translate`, {
                q: query, source: toLibreCode(source), target: toLibreCode(target), format: "text",
                ...(process.env.LINGVA_LIBRETRANSLATE_API_KEY ? { api_key: process.env.LINGVA_LIBRETRANSLATE_API_KEY } : {})
            }, { timeout: 90000, maxRedirects: 0 });
            translation = data?.translatedText;
            detected = data?.detectedLanguage?.language;
            if (source === "auto" && /\p{L}/u.test(query) && (!detected || data?.detectedLanguage?.confidence === 0))
                throw new TranslationProviderError("LibreTranslate could not detect the source language. Select the correct installed source language manually.");
            if (source === "auto" && typeof detected === "string" && !languages.target[fromProviderCode(detected) as LangCode])
                throw new TranslationProviderError("The detected source language does not have an installed translation model.");
        } else {
            throw new TranslationProviderError("Unknown translation provider. Check LINGVA_TRANSLATION_PROVIDER.");
        }

        if (typeof translation !== "string" || !translation.trim())
            throw new TranslationProviderError("Translation provider returned no translation.");
        return { translation, info: makeInfo(source, detected) };
    } catch (error) {
        return providerFailure(error);
    }
};

export type AvailableLanguages = typeof languageList | {
    all: Partial<Record<LangCode, string>>;
    source: Partial<Record<LangCode, string>>;
    target: Partial<Record<LangCode, string>>;
};

let cachedLanguages: { expires: number; languages: AvailableLanguages; url: string } | undefined;

export const invalidateAvailableLanguages = () => { cachedLanguages = undefined; };

export const getAvailableLanguages = async (provider = translationProvider()): Promise<AvailableLanguages> => {
    if (provider !== "libretranslate") return languageList;
    const url = libreUrl();
    if (cachedLanguages && cachedLanguages.url === url && cachedLanguages.expires > Date.now())
        return cachedLanguages.languages;
    try {
        const { data } = await axios.get(`${url}/languages`, { timeout: 5000, maxRedirects: 0 });
        if (!Array.isArray(data)) throw new Error("Invalid language list");
        const codes = new Set(data.map(item => fromProviderCode(item.code)));
        codes.add("auto");
        const filter = (items: typeof languageList.all) => Object.fromEntries(
            Object.entries(items).filter(([code]) => codes.has(code))
        );
        const languages = { all: filter(languageList.all), source: filter(languageList.source), target: filter(languageList.target) };
        if (Object.keys(languages.target).length < 2)
            throw new TranslationProviderError("LibreTranslate has fewer than two installed languages. Install the missing translation models.");
        cachedLanguages = { url, languages, expires: Date.now() + 60000 };
        return languages;
    } catch (error) {
        return providerFailure(error);
    }
};
