import axios from "axios";
import { getEnrichedTranslation, getPronunciationAudio, getTranslationWithDetection } from "../src/server";

jest.mock("axios");
const post = axios.post as jest.Mock;
const get = axios.get as jest.Mock;
let port = 5100;

beforeEach(() => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_AUDIO_MODE = "off";
    process.env.LINGVA_LIBRETRANSLATE_URL = `http://localhost:${++port}`;
    get.mockResolvedValueOnce({ data: [{code:"en"}, {code:"fr"}] });
    post.mockResolvedValue({ data: { translatedText: "heureux", detectedLanguage: { language: "en" } } });
});

afterEach(() => {
    delete process.env.LINGVA_TRANSLATION_PROVIDER;
    delete process.env.LINGVA_DICTIONARY_MODE;
    delete process.env.LINGVA_AUDIO_MODE;
    delete process.env.LINGVA_LIBRETRANSLATE_URL;
    jest.resetAllMocks();
});

it("returns real dictionary fields with source attribution and excludes other languages", async () => {
    process.env.LINGVA_DICTIONARY_MODE = "wiktionary";
    get.mockResolvedValueOnce({ data: { en: [{partOfSpeech:"Adjective", definitions:[{definition:"Feeling <b>joy</b>", examples:["She was happy."]}]}], fr: [{partOfSpeech:"Noun", definitions:[{definition:"wrong language"}]}] } });
    get.mockResolvedValueOnce({ data: { parse: { text: '<div class="mw-parser-output"><div class="mw-heading"><h2>English</h2></div><div><h3>Pronunciation</h3></div><ul><li><span class="IPA">/ˈhæpi/</span></li></ul><div><h3>Adjective</h3></div><ol><li>Feeling joy <span class="nyms synonym"><span lang="en">cheerful</span></span></li></ol><div><h4>Translations</h4></div><div class="NavFrame"><div class="NavHead">Feeling joy</div><div class="translations"><span lang="fr">heureux</span></div></div><div><h2>French</h2></div><ol><li><span class="nyms synonym"><span lang="fr">outside</span></span></li></ol></div>' } } });
    const { info } = await getEnrichedTranslation("auto", "fr", "happy");
    expect(info?.definitions[0].list[0]).toEqual({definition:"Feeling joy", example:"She was happy.", synonyms:["cheerful"]});
    expect(info?.similar).toEqual(["cheerful"]);
    expect(info?.pronunciation.query).toBe("/ˈhæpi/");
    expect(info?.extraTranslations[0].list[0].word).toBe("heureux");
    expect(info?.dictionary?.source).toBe("https://en.wiktionary.org/wiki/happy");
    expect(post).toHaveBeenCalledTimes(1);
});

it("does not send sentences to Wiktionary", async () => {
    process.env.LINGVA_DICTIONARY_MODE = "wiktionary";
    const result = await getEnrichedTranslation("en", "fr", "This is a long sentence to translate.");
    expect(result.translation).toBe("heureux");
    expect(get).toHaveBeenCalledTimes(1);
});

it("returns the translation when dictionary services are unavailable", async () => {
    process.env.LINGVA_DICTIONARY_MODE = "wiktionary";
    get.mockRejectedValue(new Error("offline"));
    expect((await getEnrichedTranslation("en", "fr", "unavailable")).translation).toBe("heureux");
});

it("allows local audio to be explicitly disabled", async () => {
    expect(await getPronunciationAudio("fr", "bonjour")).toBeNull();
});

it("detects a short, unambiguous French phrase locally and translates it explicitly", async () => {
    process.env.LINGVA_DICTIONARY_MODE = "off";
    post.mockResolvedValue({ data: { translatedText: "i love you" } });
    const result = await getEnrichedTranslation("auto", "en", "je t'aime");
    expect(result.translation).toBe("i love you");
    expect(result.info?.detectedSource).toBe("fr");
    expect(post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ source: "fr", target: "en" }), expect.any(Object));
});

it("shares the same detection with documents without a dictionary lookup", async () => {
    post.mockResolvedValue({ data: { translatedText: "i love you" } });
    const result = await getTranslationWithDetection("auto", "en", "je t'aime");
    expect(result.info?.detectedSource).toBe("fr");
    expect(post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ source: "fr" }), expect.any(Object));
});
