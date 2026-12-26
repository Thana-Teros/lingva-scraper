export * from "./info";
export * from "./text";
export * from "./audio";
export * from "./utils/language";
export * from "./utils/interfaces";
export * from "./providers";

import { getTranslationText } from "./text";
import { getTranslationInfo } from "./info";
import { getConfiguredTranslation, TranslationProviderError, TranslationResult, translationProvider } from "./providers";
import { isValidCode, LangCode, LanguageType } from "./utils/language";

/** Retrieves the translated text and metadata in one provider operation. */
export const getTranslation = async (source: LangCode<"source">, target: LangCode<"target">, query: string): Promise<TranslationResult> => {
    if (!isValidCode(source, LanguageType.SOURCE) || !isValidCode(target, LanguageType.TARGET) || !query.trim())
        throw new TranslationProviderError("Invalid language or empty text.");
    if (translationProvider() !== "google-scraper")
        return getConfiguredTranslation(source, target, query);
    const translation = await getTranslationText(source, target, query);
    if (!translation) throw new TranslationProviderError("Google's anonymous translation service is unavailable or rate limited.");
    return { translation, info: await getTranslationInfo(source, target, query) };
};
