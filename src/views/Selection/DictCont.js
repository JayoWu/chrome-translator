import { useState } from "react";
import Stack from "@mui/material/Stack";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import { apiDict } from "../../apis";
import { OPT_TRANS_CHATGPT } from "../../config";
import { useAsyncNow } from "../../hooks/Fetch";
import { useI18n } from "../../hooks/I18n";
import { BrowserTtsBtn } from "./AudioBtn";
import CopyBtn from "./CopyBtn";
import FavBtn from "./FavBtn";
import { dictHandlers } from "./DictHandler";

function lookup({ source, text, chatgptApi, toLang }) {
  if (source !== OPT_TRANS_CHATGPT) return dictHandlers[source].apiFn(text);

  // This one-word lookup deliberately omits page context and custom glossaries.
  return apiDict({
    text,
    fromLang: "en",
    toLang,
    docInfo: {},
    context: "",
    apiSetting: {
      apiType: OPT_TRANS_CHATGPT,
      apiSlug: chatgptApi.apiSlug,
      model: chatgptApi.model || "gpt-5.6-luna",
      autoProtectTechnicalTerms: false,
      dictPrompt:
        "Define the English word in {{to}}. Give IPA, part of speech and up to three common meanings. Use plain text, at most three short lines.",
      dictUserPrompt: "{{text}}",
    },
  });
}

function DictionaryEntry({ text, enDict, compact, chatgptApi, toLang }) {
  const i18n = useI18n();
  const [query, setQuery] = useState({ source: enDict, text });
  const { loading, error, data } = useAsyncNow(lookup, query);
  const dict = dictHandlers[query.source];
  const isChatGPT = query.source === OPT_TRANS_CHATGPT;
  const alternatives = Object.keys(dictHandlers).filter(
    (key) => key !== query.source
  );
  const word = data && dict ? dict.reWord(data) || text : text;
  const differentForm = word.toLowerCase() !== text.toLowerCase();
  const copyText = data
    ? [word, ...(isChatGPT ? [data] : dict.toText(data))].join("\n")
    : text;
  const unavailable = !loading && (error || !data);
  const dictionaryName = (key) => i18n(`dictionary_${key}`, key);

  const otherDictionaries = alternatives.map((alternate) => (
    <Button
      key={alternate}
      size="small"
      sx={{ minWidth: 0, textTransform: "none" }}
      onClick={() => setQuery({ source: alternate, text })}
    >
      {i18n("dictionary_try_other").replace(
        "{name}",
        dictionaryName(alternate)
      )}
    </Button>
  ));

  return (
    <Stack spacing={1}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="subtitle1" style={{ fontWeight: "bold" }}>
          {differentForm ? text : word}
        </Typography>
        <Stack direction="row">
          {(unavailable || isChatGPT || differentForm) && (
            <BrowserTtsBtn text={text} title={i18n("read_aloud")} />
          )}
          <CopyBtn
            text={copyText}
            title={i18n("copy")}
            copiedLabel={i18n("copy_success", "Copied")}
          />
          <FavBtn word={word} title={i18n("collect")} />
        </Stack>
      </Stack>

      <Divider />

      {loading ? (
        <CircularProgress size={16} />
      ) : unavailable ? (
        <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.5}>
          <Typography role="status" variant="body2" color="text.secondary">
            {dictionaryName(query.source)}{" "}
            {i18n(
              error
                ? "favorite_word_lookup_failed"
                : "favorite_word_definition_not_found"
            )}
          </Typography>
          <Button
            size="small"
            sx={{ minWidth: 0, textTransform: "none" }}
            onClick={() => setQuery({ ...query })}
          >
            {i18n("retry")}
          </Button>
          {chatgptApi && !isChatGPT && (
            <Button
              size="small"
              sx={{ minWidth: 0, textTransform: "none" }}
              onClick={() =>
                setQuery({
                  source: OPT_TRANS_CHATGPT,
                  text,
                  chatgptApi,
                  toLang,
                })
              }
            >
              {i18n("dictionary_try_chatgpt")}
            </Button>
          )}
          {otherDictionaries}
        </Stack>
      ) : isChatGPT ? (
        <Stack role="status">
          <Typography variant="caption" color="primary">
            {i18n("dictionary_chatgpt_source")}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
            {data}
          </Typography>
        </Stack>
      ) : (
        <Typography component="div" className="kt-word-definition">
          {differentForm && (
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              gap={1}
            >
              <Typography variant="body2" color="text.secondary">
                {dictionaryName(query.source)} · {word}
              </Typography>
              {otherDictionaries}
            </Stack>
          )}
          {dict.uiAudio(data)}
          {dict.uiTrans(data, compact)}
        </Typography>
      )}
    </Stack>
  );
}

// A manual switch applies to this lookup only. A new word starts with the
// configured dictionary and never inherits the previous result or actions.
export default function DictCont({ text, enDict, ...props }) {
  if (!text || !dictHandlers[enDict]) return null;
  return (
    <DictionaryEntry
      key={`${enDict}:${text}:${props.toLang || ""}`}
      text={text}
      enDict={enDict}
      {...props}
    />
  );
}
