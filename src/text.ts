import { readTranslationResponse, translationBody } from "./utils/translationBody";
import { parseTranslationInfo } from "./info";
import { mapGoogleCode, LangCode } from "./utils/language";
import request, { Endpoint } from "./utils/request";
import { getConfiguredTranslation, TranslationProviderError, TranslationResult, translationProvider } from "./providers";
import { isValidCode, LanguageType } from "./utils/language";

/**
 * Retrieves the translation given a pair of languages and a query
 * @param source - The code of the language to translate from
 * @param target - The code of the language to translate to
 * @param query - The text to be translated
 * @returns A single {@link string} with the translated text
 */
export const getTranslationText = async (
    source: LangCode<"source">,
    target: LangCode<"target">,
    query: string
): Promise<string | null> => {
    if (!isValidCode(source, LanguageType.SOURCE) || !isValidCode(target, LanguageType.TARGET) || !query.trim()) return null;
    if (translationProvider() !== "google-scraper")
        return getConfiguredTranslation(source, target, query).then(result => result.translation).catch(() => null);
    return getLegacyGoogleTranslation(source, target, query).then(result => result.translation).catch(() => null);
};

/** Translate through the historical Google RPC explicitly, without altering the configured provider. */
export const getLegacyGoogleTranslation = async (
    source: LangCode<"source">, target: LangCode<"target">, query: string
): Promise<TranslationResult> => {
    if (!isValidCode(source, LanguageType.SOURCE) || !isValidCode(target, LanguageType.TARGET) ||
        !query.trim() || encodeURIComponent(query).length > 7500)
        throw new TranslationProviderError("Invalid or oversized Google translation request.", 400);
    try {
        const body = translationBody(query, mapGoogleCode(source), mapGoogleCode(target));
        const { data } = await request(Endpoint.INFO).with({ body }).promise;
        const result = readTranslationResponse(data);
        const groups = result?.[1]?.[0];
        if (!Array.isArray(groups) || !groups.length) throw Error();
        const lines: string[] = [];
        for (const group of groups) {
            const parts = group?.[5];
            if (!Array.isArray(parts) || !parts.length) throw Error();
            let text = "";
            for (const part of parts) {
                if (!Array.isArray(part) || typeof part[0] !== "string" || !part[0]) throw Error();
                if (text && part[2] === true) text += " ";
                text += part[0];
            }
            lines.push(text);
        }
        const translation = lines.join("\n").trim();
        if (!translation) throw Error();
        // The text can be valid even when optional metadata has changed format.
        let info: TranslationResult["info"] = null;
        try { info = parseTranslationInfo(result, source); } catch { /* optional metadata */ }
        return { translation, info };
    } catch (error) {
        const status = (error as { response?: { status?: number } })?.response?.status;
        throw new TranslationProviderError("Google's anonymous translation service is unavailable or rate limited.",
            status === 403 || status === 429 ? status : 502);
    }
};
