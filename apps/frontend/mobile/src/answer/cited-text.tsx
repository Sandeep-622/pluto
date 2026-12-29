import { useRef, useState } from "react";
import { Platform, type AccessibilityActionEvent } from "react-native";
import type { Source } from "@pluto/shared/contract";
import { AppText, type AppTextProps, type ViewRef } from "@/ui";
import { useAnswerSources } from "./answer-context";
import { citedIds } from "./blocks";
import { CitationPopup } from "./citation";

type CitedTextProps = AppTextProps & { raw: string };

/*
 * A paragraph that may contain citation chips. On iPhone VoiceOver reads a paragraph as one element and cannot reach the
 * chips inside it, so each reference is also offered as an action of the paragraph. TalkBack reaches the chips themselves.
 */
export function CitedText({ raw, ...rest }: CitedTextProps) {
  const { byId } = useAnswerSources();
  const text = useRef<ViewRef>(null);
  const [opened, setOpened] = useState<Source | null>(null);
  const cited = Platform.OS === "ios" ? [...citedIds(raw)].flatMap((id) => byId.get(id) ?? []) : [];
  if (!cited.length) return <AppText selectable {...rest} />;
  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => setOpened(byId.get(nativeEvent.actionName) ?? null);
  return (
    <>
      <AppText
        ref={text}
        selectable
        accessibilityActions={cited.map((source) => ({ name: source.id, label: `Reference ${source.id}: ${source.title}` }))}
        onAccessibilityAction={onAccessibilityAction}
        {...rest}
      />
      {opened ? <CitationPopup source={opened} open anchor={text} onClose={() => setOpened(null)} /> : null}
    </>
  );
}
