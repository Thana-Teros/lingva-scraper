import { readTranslationResponse, translationBody } from "./utils/translationBody";
import { mapGoogleCode, LangCode } from "./utils/language";
import request, { Endpoint } from "./utils/request";
import * as parse from "./utils/parse";
import { Data } from "./utils/types";
import { TranslationInfo } from "./utils/interfaces";
import { getConfiguredTranslation, translationProvider } from "./providers";
import { isValidCode, LanguageType } from "./utils/language";

export const parseTranslationInfo = (data: Data, source: LangCode<"source">): TranslationInfo => parse.undefinedFields({
    detectedSource: source === "auto" ? parse.detected(data) : undefined,
    typo: parse.typo(data),
    pronunciation: {
        query: parse.pronunciation.query(data),
        translation: parse.pronunciation.translation(data)
    },
    definitions: parse.list.definitions(data),
    examples: parse.list.examples(data),
    similar: parse.list.similar(data),
    extraTranslations: parse.list.translations(data)
});

/**
 * Retrieves the full translation information given a pair of languages and a query
 * @param source - The code of the language to translate from
 * @param target - The code of the language to translate to
 * @param query - The text to be translated
 * @returns An element with all the information, as defined in {@link TranslationInfo}
 */
export const getTranslationInfo = async (
    source: LangCode<"source">,
    target: LangCode<"target">,
    query: string
): Promise<TranslationInfo | null> => {
    if (!isValidCode(source, LanguageType.SOURCE) || !isValidCode(target, LanguageType.TARGET) || !query.trim()) return null;
    if (translationProvider() !== "google-scraper")
        return getConfiguredTranslation(source, target, query).then(result => result.info).catch(() => null);
    const parsedSource = mapGoogleCode(source);
    const parsedTarget = mapGoogleCode(target);

    const body = translationBody(query, parsedSource, parsedTarget);

    return request(Endpoint.INFO)
        .with({ body })
        .doing(({ data }) => parseTranslationInfo(readTranslationResponse(data), source));
};
