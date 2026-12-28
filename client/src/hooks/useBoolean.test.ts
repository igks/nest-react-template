import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useBoolean } from './useBoolean';

describe('useBoolean', () => {
  it('is false without a start value', () => {
    const { result } = renderHook(() => useBoolean());
    expect(result.current.value).toBe(false);
  });

  it.each([true, false])('starts with %s when that is given', (start) => {
    const { result } = renderHook(() => useBoolean(start));
    expect(result.current.value).toBe(start);
  });

  it('becomes true and false, also when set twice', () => {
    const { result } = renderHook(() => useBoolean());
    act(() => result.current.setTrue());
    act(() => result.current.setTrue());
    expect(result.current.value).toBe(true);
    act(() => result.current.setFalse());
    act(() => result.current.setFalse());
    expect(result.current.value).toBe(false);
  });

  it('keeps the same functions, so they are safe in dependency lists', () => {
    const { result } = renderHook(() => useBoolean());
    const { setTrue, setFalse } = result.current;
    act(() => setTrue());
    expect(result.current.setTrue).toBe(setTrue);
    expect(result.current.setFalse).toBe(setFalse);
  });
});
