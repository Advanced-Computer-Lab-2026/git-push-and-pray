import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useVoice } from './useVoice';

it('submits the complete final utterance once and discards failed recordings', () => {
  let recognition;
  class Recognition {
    constructor() { recognition = this; }
    start() {}
    abort() {}
  }
  vi.stubGlobal('SpeechRecognition', Recognition);
  const onFinal = vi.fn();
  const onUnclear = vi.fn();
  const view = renderHook(() => useVoice({ onFinal, onUnclear }));
  const segment = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal });
  try {
    act(() => view.result.current.start());
    act(() => recognition.onresult({ results: [segment('find a tutor', true), segment('for', false)] }));
    act(() => recognition.onspeechstart());
    expect(view.result.current.speechActive).toBe(true);
    act(() => recognition.onspeechend());
    expect(view.result.current.speechActive).toBe(false);
    expect(onFinal).not.toHaveBeenCalled();
    act(() => recognition.onresult({ results: [segment('find a tutor', true), segment('for CSEN 301', true)] }));
    act(() => recognition.onend());
    expect(onFinal.mock.calls).toEqual([['find a tutor for CSEN 301']]);
    act(() => view.result.current.start());
    act(() => recognition.onresult({ results: [segment('confirm', true)] }));
    act(() => recognition.onerror({ error: 'network' }));
    act(() => recognition.onend());
    expect(onFinal).toHaveBeenCalledTimes(1);
    act(() => view.result.current.start());
    act(() => recognition.onresult({ results: [Object.assign([{ transcript: 'yes', confidence: 0.25 }], { isFinal: true })] }));
    act(() => recognition.onend());
    expect(onUnclear).toHaveBeenCalledWith('yes');
    expect(onFinal).toHaveBeenCalledTimes(1);
    act(() => view.result.current.start());
    act(() => recognition.onerror({ error: 'no-speech' }));
    act(() => recognition.onend());
    expect(onUnclear).toHaveBeenLastCalledWith('');
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});
