import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { subscribeToPanelEvents } from "./panel-events";

let sources: FakeEventSource[] = [];

class FakeEventSource extends EventTarget {
  readyState = 1;
  constructor(readonly url: string) {
    super();
    sources.push(this);
  }
  close() {
    this.readyState = 2;
  }
}

beforeEach(() => {
  sources = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => vi.unstubAllGlobals());

it("shares one stream and closes it after the last listener leaves", () => {
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = subscribeToPanelEvents(["refresh"], first);
  const stopSecond = subscribeToPanelEvents(
    ["refresh", "jobs.changed"],
    second,
  );
  expect(sources).toHaveLength(1);
  expect(sources[0]!.url).toBe("/api/v1/events");

  sources[0]!.dispatchEvent(new Event("refresh"));
  sources[0]!.dispatchEvent(new Event("jobs.changed"));
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);

  stopFirst();
  stopFirst();
  sources[0]!.dispatchEvent(new Event("refresh"));
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(3);
  expect(sources[0]!.readyState).toBe(1);

  stopSecond();
  expect(sources[0]!.readyState).toBe(2);
});

it("opens a new stream when the server has ended the shared one", () => {
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = subscribeToPanelEvents(["refresh"], first);
  sources[0]!.readyState = 2;
  const stopSecond = subscribeToPanelEvents(["refresh"], second);
  expect(sources).toHaveLength(2);

  sources[1]!.dispatchEvent(new Event("refresh"));
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
  stopFirst();
  stopSecond();
  expect(sources[1]!.readyState).toBe(2);
});

it("opens the stream again after the server closed it with an error", () => {
  vi.useFakeTimers();
  try {
    const refresh = vi.fn();
    const stop = subscribeToPanelEvents(["refresh"], refresh);
    // While the browser reconnects by itself, there is nothing to do.
    sources[0]!.readyState = 0;
    sources[0]!.dispatchEvent(new Event("error"));
    vi.runAllTimers();
    expect(sources).toHaveLength(1);

    sources[0]!.readyState = 2;
    sources[0]!.dispatchEvent(new Event("error"));
    expect(sources).toHaveLength(1);
    vi.runAllTimers();
    expect(sources).toHaveLength(2);
    sources[1]!.dispatchEvent(new Event("refresh"));
    expect(refresh).toHaveBeenCalledTimes(1);

    sources[1]!.readyState = 2;
    sources[1]!.dispatchEvent(new Event("error"));
    stop();
    vi.runAllTimers();
    expect(sources).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});

it("does nothing where the browser has no event streams", () => {
  vi.stubGlobal("EventSource", undefined);
  expect(() => subscribeToPanelEvents(["refresh"], vi.fn())()).not.toThrow();
});
