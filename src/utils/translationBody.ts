import { Data } from "./types";

export function translationBody(query: string, parsedSource: string, parsedTarget: string): string {
    const reqData = JSON.stringify([[query, parsedSource, parsedTarget, true], [null]]);
    const reqBoilerplate = JSON.stringify([[["MkEWBc", reqData, null, "generic"]]]);
    return "f.req=" + encodeURIComponent(reqBoilerplate);
}

export function readTranslationResponse(data: unknown): Data {
    if (typeof data !== "string") throw new Error("Invalid Google response");
    for (const line of data.split("\n")) {
        if (!line.trimStart().startsWith("[[")) continue;
        const rows: unknown[] = JSON.parse(line);
        const row = rows.find(item => Array.isArray(item) && item[0] === "wrb.fr" && item[1] === "MkEWBc");
        if (Array.isArray(row) && typeof row[2] === "string") return JSON.parse(row[2]);
    }
    throw new Error("Missing Google translation response");
}
