import { useLayoutEffect, useState } from "react";
import { OPT_DICT_MAP } from "../../config/api";
import {
  getFollowBoxPosition,
  getMaxTranBoxContentWidth,
  getMaxTranBoxContentHeight,
} from "../../libs/tranboxPosition";
import DraggableResizable from "./DraggableResizable";
import TranslationPanelHeader from "../../components/TranslationPanel/Header";
import TranslationPanelContent from "../../components/TranslationPanel/Content";
import { MSG_OPEN_SEPARATE_WINDOW } from "../../config/msg";
import { sendBgMsg } from "../../libs/msg";
import { isExt } from "../../libs/client";
import { isValidWord } from "../../libs/utils";

export { getOverflowMenuPosition } from "../../components/TranslationPanel/Header";

const openSeparateWindow = () => sendBgMsg(MSG_OPEN_SEPARATE_WINDOW);
const wordCardSize = () => ({
  w: Math.min(352, getMaxTranBoxContentWidth()),
  h: Math.min(290, getMaxTranBoxContentHeight()),
});

/** Add selection behavior and its draggable host to the shared panel. */
export default function TranBox(props) {
  const { selectionRect, text, tranboxSetting, showBox } = props;
  const isWordSelection = Boolean(
    showBox &&
      selectionRect &&
      text &&
      isValidWord(text) &&
      OPT_DICT_MAP.has(tranboxSetting.enDict)
  );
  const [expanded, setExpanded] = useState(false);
  const [wordSize, setWordSize] = useState(wordCardSize);
  const [wordPosition, setWordPosition] = useState({ x: 0, y: 0 });

  // Keep manual window dimensions and the temporary anchored card independent.
  useLayoutEffect(() => {
    setExpanded(false);
    if (!isWordSelection) return;
    const positionCard = () => {
      const size = wordCardSize();
      setWordSize(size);
      setWordPosition(
        getFollowBoxPosition(
          selectionRect,
          tranboxSetting.boxOffsetX ?? 0,
          tranboxSetting.boxOffsetY ?? 10,
          size
        )
      );
    };
    positionCard();
    window.addEventListener("resize", positionCard);
    return () => window.removeEventListener("resize", positionCard);
  }, [
    isWordSelection,
    selectionRect,
    tranboxSetting.boxOffsetX,
    tranboxSetting.boxOffsetY,
  ]);
  const compactWord = isWordSelection && !expanded;
  const simpleStyle = compactWord || props.simpleStyle;
  const setSimpleStyle = props.setSimpleStyle;
  const hideClickAway = props.hideClickAway;
  const setHideClickAway = props.setHideClickAway;
  const followSelection = props.followSelection;
  const setFollowSelection = props.setFollowSelection;

  let realApiSlugs = props.tranboxSetting.apiSlugs;
  // Skip translation for single words when configured to show only dictionary results and suggestions.
  if (props.tranboxSetting.singleWordNoTrans && isValidWord(props.text)) {
    // Clear the translation engine API slugs.
    realApiSlugs = [];
  }

  return props.showBox ? (
    <DraggableResizable
      data-word-card={compactWord || undefined}
      position={compactWord ? wordPosition : props.boxPosition}
      size={compactWord ? wordSize : props.boxSize}
      setSize={compactWord ? setWordSize : props.setBoxSize}
      setPosition={compactWord ? setWordPosition : props.setBoxPosition}
      autoHeight={compactWord || props.tranboxSetting.autoHeight}
      header={
        <TranslationPanelHeader
          onClose={() => props.setShowBox(false)}
          onOpenSeparateWindow={isExt ? openSeparateWindow : undefined}
          draggable
          simpleStyle={simpleStyle}
          setSimpleStyle={compactWord ? undefined : setSimpleStyle}
          wordExpanded={expanded}
          onToggleWord={
            isWordSelection ? () => setExpanded((value) => !value) : undefined
          }
          hideClickAway={hideClickAway}
          setHideClickAway={setHideClickAway}
          followSelection={followSelection}
          setFollowSelection={setFollowSelection}
        />
      }
      onClick={(e) => e.stopPropagation()}
    >
      <TranslationPanelContent
        compactWord={compactWord}
        simpleStyle={simpleStyle}
        text={props.text}
        setText={props.setText}
        syncExternalTextWhileEditing
        apiSlugs={realApiSlugs}
        fromLang={props.tranboxSetting.fromLang}
        toLang={props.tranboxSetting.toLang}
        toLang2={props.tranboxSetting.toLang2}
        transApis={props.transApis}
        prompts={props.prompts}
        langDetector={props.langDetector}
        translateVariants={props.translateVariants}
        parseLatex={props.parseLatex}
        enDict={props.tranboxSetting.enDict}
        enSug={props.tranboxSetting.enSug}
        aiDictApiSlug={props.tranboxSetting.aiDictApiSlug}
        aiDictPromptSlug={props.tranboxSetting.aiDictPromptSlug}
        selectionContext={props.selectionContext}
      />
    </DraggableResizable>
  ) : null;
}
