import axios from "axios";
import { getTranslation, getAvailableLanguages, getAudio } from "../src";

jest.mock("axios");
const post = axios.post as jest.Mock;
const get = axios.get as jest.Mock;

afterEach(() => {
    delete process.env.LINGVA_TRANSLATION_PROVIDER;
    delete process.env.LINGVA_GOOGLE_API_KEY;
    delete process.env.LINGVA_LIBRETRANSLATE_URL;
    delete process.env.LINGVA_LIBRETRANSLATE_API_KEY;
    jest.resetAllMocks();
});

it("uses one Google Cloud request with automatic language detection", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "google-cloud";
    process.env.LINGVA_GOOGLE_API_KEY = "test-only-key";
    post.mockResolvedValue({ data: { data: { translations: [{ translatedText: "Bonjour", detectedSourceLanguage: "en" }] } } });
    const result = await getTranslation("auto", "fr", "Hello");
    expect(result.translation).toBe("Bonjour");
    expect(result.info?.detectedSource).toBe("en");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("https://translation.googleapis.com/language/translate/v2", {
        q: "Hello", target: "fr", format: "text"
    }, expect.objectContaining({ headers: { "X-Goog-Api-Key": "test-only-key" }, maxRedirects: 0 }));
});

it("does not call Google without a configured API key", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "google-cloud";
    await expect(getTranslation("en", "fr", "Hello")).rejects.toThrow("API key is missing");
    expect(post).not.toHaveBeenCalled();
});

it("allows an explicit provider for one request without changing the configured default", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_GOOGLE_API_KEY = "test-only-key";
    post.mockResolvedValue({ data: { data: { translations: [{ translatedText: "Bonjour" }] } } });
    expect((await getTranslation("en", "fr", "Hello", "google-cloud")).translation).toBe("Bonjour");
    expect(process.env.LINGVA_TRANSLATION_PROVIDER).toBe("libretranslate");
    expect(post).toHaveBeenCalledTimes(1);
});

it("uses only the configured LibreTranslate service and maps Traditional Chinese", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_LIBRETRANSLATE_URL = "http://localhost:5000/";
    get.mockResolvedValue({ data: [{code:"en"}, {code:"zh-Hant"}] });
    post.mockResolvedValue({ data: { translatedText: "你好", detectedLanguage: { language: "en" } } });
    const result = await getTranslation("auto", "zh_HANT", "Hello");
    expect(result.translation).toBe("你好");
    expect(result.info?.detectedSource).toBe("en");
    expect(post).toHaveBeenCalledWith("http://localhost:5000/translate", {
        q: "Hello", source: "auto", target: "zt", format: "text"
    }, expect.objectContaining({ maxRedirects: 0 }));
    expect(await getAudio("en", "Hello")).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
});

it("returns the installed languages with auto detection", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_LIBRETRANSLATE_URL = "http://localhost:5001";
    get.mockResolvedValue({ data: [{ code: "en" }, { code: "fr" }, { code: "zt" }] });
    const languages = await getAvailableLanguages();
    expect(Object.keys(languages.source)).toEqual(expect.arrayContaining(["auto", "en", "fr"]));
    expect(Object.keys(languages.target)).toEqual(expect.arrayContaining(["en", "fr", "zh_HANT"]));
    expect(languages.target).not.toHaveProperty("de");
    expect(languages.target).not.toHaveProperty("auto");
});

it("reports a provider rate limit without retrying or switching providers", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_LIBRETRANSLATE_URL = "http://localhost:5002";
    get.mockResolvedValue({ data: [{code:"en"}, {code:"fr"}] });
    (axios.isAxiosError as unknown as jest.Mock).mockReturnValue(true);
    post.mockRejectedValue({ response: { status: 429 } });
    await expect(getTranslation("en", "fr", "Hello")).rejects.toThrow("rate limit");
    expect(post).toHaveBeenCalledTimes(1);
});

it("rejects an English-only LibreTranslate installation rather than returning unchanged text", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_LIBRETRANSLATE_URL = "http://localhost:5003";
    get.mockResolvedValue({ data: [{code:"en"}] });
    await expect(getTranslation("auto", "en", "je t'aime")).rejects.toThrow("fewer than two installed languages");
    expect(post).not.toHaveBeenCalled();
});

it("rejects an unsuccessful automatic detection rather than reporting English", async () => {
    process.env.LINGVA_TRANSLATION_PROVIDER = "libretranslate";
    process.env.LINGVA_LIBRETRANSLATE_URL = "http://localhost:5004";
    get.mockResolvedValue({ data: [{code:"en"}, {code:"fr"}] });
    post.mockResolvedValue({data:{translatedText:"je t'aime", detectedLanguage:{language:"en",confidence:0}}});
    await expect(getTranslation("auto", "en", "je t'aime")).rejects.toThrow("could not detect the source language");
});
