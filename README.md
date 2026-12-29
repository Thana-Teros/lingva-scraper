<div align="center">
    <img src="img/logo.svg" width="128">
    <h1>Lingva Scraper</h1>
    <a href="https://github.com/Thana-Teros/lingva-scraper/tree/v1.3.2"><img src="https://img.shields.io/badge/version-1.3.2-20B2AA" alt="Version 1.3.2"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/Thana-Teros/lingva-scraper" alt="License"></a>
    <br />
    Translation, pronunciation and dictionary library for <a href="https://github.com/Thana-Teros/lingva-translate">Lingva Translate</a>
    <hr />
</div>

This fork of [thedaviddelta/lingva-scraper](https://github.com/thedaviddelta/lingva-scraper) retains the original Google scraper API and adds configurable LibreTranslate and Google Cloud Translation Basic providers, local pronunciation synthesis, dictionary enrichment and improved automatic detection of short phrases.

## Integration branch

`integration/balrog57` contains the unreleased 1.4.0-integration.1 package. It restores the legacy Google text path using the `MkEWBc` information RPC and shares the same request for text and metadata. The original upstream endpoint remains unofficial and may become unavailable. The latest stable package remains 1.3.2.

The combined `getTranslation(source, target, query, provider?)` function accepts an explicit provider for one operation, without changing the deployment-level default. Node.js clients can use `getTranslationWithDetection` from `lingva-scraper/dist/server` for translation and automatic detection without dictionary or speech lookups, and `getEnrichedTranslation` with the optional fourth provider argument for full information. See `VERSIONS.md` for the archived package and integration digest.

## Installation

The [Lingva Translate Docker image](https://github.com/Thana-Teros/lingva-translate#deployment) already includes the compiled 1.3.2 package and its runtime dependencies. For the full web application, use its Docker deployment instructions.

For a separate Node.js application, build and install the fork from its tagged source. The fork is distributed through GitHub; the npm registry package named `lingva-scraper` is the original upstream package.

```sh
git clone --branch v1.3.2 https://github.com/Thana-Teros/lingva-scraper.git
cd lingva-scraper
yarn install --frozen-lockfile
yarn build
yarn pack --filename lingva-scraper-1.3.2.tgz
```

Install the resulting tarball in your own project using its absolute path.

```sh
yarn add file:/absolute/path/lingva-scraper-1.3.2.tgz
```

Alternatively, use `npm install /absolute/path/lingva-scraper-1.3.2.tgz`. Both CommonJS and named ES module imports are supported.

## Configuration

Configure the following environment variables in the Node.js server before calling the library.

| Variable | Standalone default | Description |
| --- | --- | --- |
| `LINGVA_TRANSLATION_PROVIDER` | `google-scraper` | `libretranslate` for a LibreTranslate server, `google-cloud` for the official Google Cloud Translation Basic API, or `google-scraper` for the original anonymous Google service. |
| `LINGVA_LIBRETRANSLATE_URL` | `http://127.0.0.1:5000` | Base URL of a running LibreTranslate service. |
| `LINGVA_LIBRETRANSLATE_API_KEY` | — | Optional LibreTranslate API key. |
| `LINGVA_GOOGLE_API_KEY` | — | Required for `google-cloud`. Enable the Translation API in Google Cloud and keep the key on the server. |
| `LINGVA_AUDIO_MODE` | `local` | `local` (eSpeak NG and LAME), `legacy` (anonymous Google speech) or `off`. |
| `LINGVA_ENABLE_LEGACY_AUDIO` | — | Set `true` to enable legacy speech with a non-legacy translation provider. Without an explicit audio mode, it selects legacy speech in the server helper. |
| `LINGVA_DICTIONARY_MODE` | `off` | `local` (prepared SQLite indexes), `wiktionary` (online English Wiktionary) or `off`. |
| `LINGVA_DICTIONARY_DIR` | `/home/libretranslate/.local/share/lingva-dictionaries` | Directory containing the prepared local indexes. |

The Lingva Translate Docker image supplies different defaults for the translation and dictionary modes (`libretranslate` and `local`, respectively), starts an integrated LibreTranslate service when required, and prepares models and dictionaries. The standalone library connects to a running translation service; provisioning models belongs to that service.

LibreTranslate uses the installed language list and returns provider errors when translation or automatic language detection fails. Google Cloud requires internet access and is subject to its [pricing and quotas](https://cloud.google.com/translate/pricing). The legacy Google endpoint can be blocked or rate limited. The selected provider handles each request independently, and local audio and dictionary settings can be used with any translation provider.

## Usage

### Translation and available languages

```typescript
import { getTranslation, getAvailableLanguages } from "lingva-scraper";

const { translation, info } = await getTranslation("auto", "en", "Bonjour");
const languages = await getAvailableLanguages();

console.log(translation, info?.detectedSource);
console.log(languages.source, languages.target);
```

`getTranslation(source, target, query)` returns a `Promise<TranslationResult>` containing the translated text and optional metadata (`info` can be `null`). Use it for a combined translation and metadata lookup. It throws `TranslationProviderError` on provider failure or invalid input. `getAvailableLanguages()` returns the `all`, `source` and `target` language maps, filtered to the installed LibreTranslate languages when that provider is selected.

The original `getTranslationText` and `getTranslationInfo` methods remain available for compatibility. Calling both separately can trigger two translation operations with the new providers.

```typescript
import { getTranslationText, getTranslationInfo, getAudio } from "lingva-scraper";

const text = await getTranslationText("auto", "es", "win");
const details = await getTranslationInfo("zh", "en", "早安");
const legacyAudio = await getAudio("fr", "Bonjour");
```

| Function | Return type |
| --- | --- |
| `getTranslationText(source, target, query)` | `Promise<string \| null>` |
| `getTranslationInfo(source, target, query)` | `Promise<TranslationInfo \| null>` |
| `getAudio(lang, text, isSlow?)` | `Promise<number[] \| null>`; original Google speech helper. |

### Server-side enrichment and speech

Import the Node.js-only helpers from `lingva-scraper/dist/server` to combine translation with pronunciation and dictionary features.

```typescript
import { getEnrichedTranslation, getPronunciationAudio } from "lingva-scraper/dist/server";

const { translation, info } = await getEnrichedTranslation("auto", "en", "je t'aime");
const audio = await getPronunciationAudio("fr", "Bonjour");

console.log(translation, info?.detectedSource, info?.definitions);
```

`getEnrichedTranslation` uses [TinyLD](https://github.com/komodojp/tinyld) to supplement LibreTranslate's detection for unambiguous short phrases, and enriches the result with phonetic pronunciation, definitions, examples, synonyms, alternative translations and source attribution when available. The server helper returns the same `TranslationResult` shape as `getTranslation`.

`getPronunciationAudio(lang, text, isSlow?)` returns a serializable audio byte array or `null`. Install [eSpeak NG](https://github.com/espeak-ng/espeak-ng) and LAME for offline speech. Local speech is encoded as MP3 when possible, with WAV as a fallback. Available voices depend on eSpeak NG, and text is limited to 200 characters. Set `isSlow` to `true` for slower pronunciation.

### Dictionary setup

For local mode on Linux, use Python 3 and the package's `scripts/dictionary.py` installer. For example, from the cloned package directory:

```sh
export LINGVA_DICTIONARY_DIR="$PWD/dictionaries"
python3 scripts/dictionary.py install "$LINGVA_DICTIONARY_DIR" en,fr
export LINGVA_DICTIONARY_MODE=local
```

The installer obtains Wiktionary data from [Kaikki/Wiktextract](https://kaikki.org/dictionary/rawdata.html) and creates SQLite indexes. English uses the compact Simple English edition. Supported local languages are `cs,de,el,en,es,fr,id,it,ja,ko,ms,nl,pl,pt,ru,th,tr,vi,zh`. The French dataset is approximately 700 MB compressed. Persist the directory to reuse the indexes across deployments.

With `LINGVA_DICTIONARY_MODE=wiktionary`, the helper fetches matching short entries from English Wiktionary without local indexes, returning English glosses where available. Both modes include entry source and license information; the dictionary content retains the original license. A frequency of `0` indicates that frequency data is unavailable.

## Development and tests

Use Node.js and Yarn Classic to build and run the provider and enrichment tests.

```sh
yarn install --frozen-lockfile
yarn build
yarn test --runInBand tests/providers.test.ts tests/enrichment.test.ts
```

These tests mock remote provider calls. The original live scraper tests depend on anonymous Google endpoints and can fail when those services are blocked. The [Lingva Translate Docker workflow](https://github.com/Thana-Teros/lingva-translate/actions/workflows/docker.yml) also exercises actual LibreTranslate translations, speech and dictionary integration.

## Utilities

There are also some utility constants and functions exported in order to ease the use of the package.

+ `LanguageType`

An enumeration representing the two language types (*source* and *target*) and very used among the rest of utilities.

```typescript
import { LanguageType } from "lingva-scraper";

LanguageType.SOURCE // "source"
LanguageType.TARGET // "target"
```

+ `languageList`

An object that includes the whole list of languages used in this package, as well as two other properties with the language list filtered by type.

```typescript
import { languageList } from "lingva-scraper";

languageList.all // whole list
languageList.source // i.e. languageList[LanguageType.SOURCE]
languageList.target // i.e. languageList[LanguageType.TARGET]
```

+ `isValidCode()`

A function that checks whether a string is a valid language code, optionally differentiating it based on a certain language type.

```typescript
import { isValidCode } from "lingva-scraper";

const isValidLang = isValidCode(str);
const isValidSource = isValidCode(str, LanguageType.SOURCE);
```

+ `replaceExceptedCode()`

A function that checks whether a language code is valid regarding a language type, and changes it with a suitable replacement if not.

```typescript
import { replaceExceptedCode } from "lingva-scraper";

const targetLang = replaceExceptedCode(LanguageType.TARGET, lang);
```

+ `mapGoogleCode()`

A function that maps the given *Lingva* language code with a valid *Google* one, in case they're different.

```typescript
import { mapGoogleCode } from "lingva-scraper";

const googleLang = mapGoogleCode(lang);
```

+ `mapLingvaCode()`

A function that maps the given *Google* language code with a valid *Lingva* one, in case they're different.

```typescript
import { mapLingvaCode } from "lingva-scraper";

const lang = mapLingvaCode(googleLang);
```


## Related projects

+ [Lingva Translate](https://github.com/Thana-Teros/lingva-translate) - The maintained web application that includes this library
+ [SimplyTranslate-Engines](https://codeberg.org/SimpleWeb/SimplyTranslate-Engines) - The backend for SimplyTranslate, which helped to discover some key endpoints
+ [Kainet Scraper](https://github.com/thedaviddelta/kainet-scraper) - A YouTube Music scraper built by the same author with a similar structure


## Contributors

Maintained since 2026 by [Thana-Teros](https://github.com/Thana-Teros). Thanks to the original contributors ([emoji key](https://allcontributors.org/docs/en/emoji-key)):

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<table>
  <tr>
    <td align="center"><a href="https://fosstodon.org/@thedaviddelta"><img src="https://avatars.githubusercontent.com/u/6679900?v=4?s=100" width="100px;" alt=""/><br /><sub><b>David</b></sub></a><br /><a href="https://github.com/thedaviddelta/lingva-scraper/commits?author=thedaviddelta" title="Code">💻</a> <a href="https://github.com/thedaviddelta/lingva-scraper/commits?author=thedaviddelta" title="Documentation">📖</a> <a href="#design-thedaviddelta" title="Design">🎨</a> <a href="https://github.com/thedaviddelta/lingva-scraper/commits?author=thedaviddelta" title="Tests">⚠️</a></td>
  </tr>
</table>

<!-- markdownlint-restore -->
<!-- prettier-ignore-end -->

<!-- ALL-CONTRIBUTORS-LIST:END -->

This project follows the [all-contributors](https://github.com/all-contributors/all-contributors) specification. Contributions of any kind welcome!


## License

[![](https://www.gnu.org/graphics/gplv3-with-text-136x68.png)](https://www.gnu.org/licenses/gpl-3.0.html)

Copyright © 2026 [Thana-Teros](https://github.com/Thana-Teros) & contributors.

Original copyright © 2022 [thedaviddelta](https://github.com/thedaviddelta) & contributors.

This project is [GNU GPLv3](./LICENSE) licensed.
