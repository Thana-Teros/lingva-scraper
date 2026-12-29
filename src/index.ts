export * from "./info";
export * from "./text";
export * from "./audio";
export * from "./utils/language";
export * from "./utils/interfaces";
export * from "./providers";

import { getLegacyGoogleTranslation } from "./text";
import { getConfiguredTranslation, TranslationProviderError, TranslationResult, translationProvider } from "./providers";
import { isValidCode, LangCode, LanguageType } from "./utils/language";

/** Retrieves the translated text and metadata in one provider operation. */
export const getTranslation = async (source: LangCode<"source">, target: LangCode<"target">, query: string,
    provider = translationProvider()): Promise<TranslationResult> => {
    if (!isValidCode(source, LanguageType.SOURCE) || !isValidCode(target, LanguageType.TARGET) || !query.trim())
        throw new TranslationProviderError("Invalid language or empty text.");
    return provider === "google-scraper" ? getLegacyGoogleTranslation(source, target, query) :
        getConfiguredTranslation(source, target, query, provider);
};
