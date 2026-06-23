import { Fragment } from "react";
import { getQueryTerms } from "./queryTerms";

export type HighlightedTextSegment = {
  text: string;
  isHighlighted: boolean;
};

const getHighlightTerms = (query: string): string[] => {
  const terms = getQueryTerms(query);

  return Array.from(new Set(terms)).sort((left, right) => right.length - left.length);
};

const appendSegment = (
  segments: HighlightedTextSegment[],
  text: string,
  isHighlighted: boolean
): void => {
  if (text.length === 0) {
    return;
  }

  const previousSegment = segments[segments.length - 1];

  if (previousSegment && previousSegment.isHighlighted === isHighlighted) {
    previousSegment.text += text;
    return;
  }

  segments.push({ text, isHighlighted });
};

export const getHighlightedTextSegments = (text: string, query: string): HighlightedTextSegment[] => {
  const terms = getHighlightTerms(query);

  if (terms.length === 0 || text.length === 0) {
    return [{ text, isHighlighted: false }];
  }

  const normalizedText = text.toLocaleLowerCase("ja-JP");
  const segments: HighlightedTextSegment[] = [];
  let plainStart = 0;
  let index = 0;

  while (index < text.length) {
    const matchedTerm = terms.find((term) => normalizedText.slice(index, index + term.length) === term);

    if (!matchedTerm) {
      index += 1;
      continue;
    }

    appendSegment(segments, text.slice(plainStart, index), false);
    appendSegment(segments, text.slice(index, index + matchedTerm.length), true);
    index += matchedTerm.length;
    plainStart = index;
  }

  appendSegment(segments, text.slice(plainStart), false);

  return segments.length > 0 ? segments : [{ text, isHighlighted: false }];
};

type HighlightedTextProps = {
  text: string;
  query: string;
};

export const HighlightedText = ({ text, query }: HighlightedTextProps) => (
  <>
    {getHighlightedTextSegments(text, query).map((segment, index) =>
      segment.isHighlighted ? (
        <mark className="queryHighlight" key={index}>
          {segment.text}
        </mark>
      ) : (
        <Fragment key={index}>{segment.text}</Fragment>
      )
    )}
  </>
);
