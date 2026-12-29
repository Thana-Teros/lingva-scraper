# Versions

## 1.4.0-integration.1 (integration branch, unreleased)

- Integrate Balrog57's Google RPC correction and retain the original nullable scraper APIs.
- Share a single RPC response for combined text and metadata, support explicit per-request providers, and share TinyLD detection between the text and document paths.
- Archive the exact published application dependency `archives/lingva-scraper-1.3.2.tgz`, SHA-256 `b99580bfe8578e59c34629f9fe8bb00b39c5c6bedc11d0b2cf105a0205ed1fbc`.
- Integration package bundled in the application branch, SHA-256 `da9cbd1cf355126b8fd4e41bbd0a8706e6501fdbae2b0c74e7e08a58de0e45`.

## 1.3.2

- Complement LibreTranslate's native autodetection using a local, independent TinyLD exact match for unambiguous short phrases such as `je t'aime`.
- Retain the native detector for ambiguous and lower-scoring guesses.
- Preserve the exact 1.3.1 package in `archives/lingva-scraper-1.3.1.tgz`, SHA-256 `57d71e678270c88cd3d8e7405c1fbb6d0047b394beffec2f21f2a7e13aa9e275`.

## 1.3.1

- Refuse empty/incomplete LibreTranslate language sets and zero-confidence automatic language detection instead of showing unchanged text as a successful translation.
- Recognize current LibreTranslate Chinese language aliases and preserve valid detected source codes.
- Encode local PCM speech through LAME's raw-input path when available.
- Preserve the exact preceding package `archives/lingva-scraper-1.3.0.tgz` (SHA-256 `aad6ee2f09816a0c2a8181636c4711c30bca7ade9767a056b1ef18b22bb7410f`).

## 1.3.0

- Add server-side eSpeak NG speech synthesis, compressed MP3 output, local Kaikki dictionary indexes, and live English Wiktionary dictionary retrieval.
- Include pronunciations, definitions, examples, synonyms, dictionary translations and source attribution when available; translation remains available if enrichment fails.
- Preserve 1.2.0's exact package in `archives/lingva-scraper-1.2.0.tgz`, SHA-256 `1eac98dc148bd06ef9b3e02480851e9c415cde99c940bfe0f248a4c121f5642b`.

## 1.2.0

- Add LibreTranslate and Google Cloud Translation providers, with a combined translation operation and language discovery.
- Preserve legacy scraper output contracts; stop retrying on Google 403/429 responses and apply request timeouts.
- Provider regression tests cover automatic detection, configuration, language mapping, and rate limits.

## 1.1.0 (upstream)

Original npm tarball preserved byte-for-byte in [archives/lingva-scraper-1.1.0.tgz](archives/lingva-scraper-1.1.0.tgz).

SHA-256: `eadc2896ce694df1643c5262ec05420f4835a3ba00aae97320544b85a2cc6e86`.
