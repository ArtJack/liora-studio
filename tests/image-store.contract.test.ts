/**
 * One set of assertions, run against the shared fake and against the Vercel
 * Blob adapter. The adapter gets a stand-in for @vercel/blob's `put` that
 * answers in the shape the library declares (PutBlobResult): this checks our
 * mapping, not the Blob service, which no test here calls.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PutBlobResult, PutCommandOptions } from "@vercel/blob";
import { ImageStoreError, vercelBlobImageStore, type BlobPut, type ImageStore } from "@/lib/images/image-store";
import { FakeImageStore } from "./fakes/image-store";
import { PNG } from "./fixtures/images";

type PutCall = { pathname: string; body: Buffer; options: PutCommandOptions };

function blobPut(calls: PutCall[], failure?: Error): BlobPut {
  return async (pathname, body, options): Promise<PutBlobResult> => {
    calls.push({ pathname, body, options });
    if (failure) throw failure;
    const url = `https://store.public.blob.test/${pathname}`;
    return {
      url,
      downloadUrl: `${url}?download=1`,
      pathname,
      contentType: options.contentType ?? "",
      contentDisposition: `inline; filename="${pathname.split("/").pop()}"`,
      etag: '"etag-1"',
    };
  };
}

const subjects: { name: string; accepting: () => ImageStore; refusing: (cause: Error) => ImageStore }[] = [
  {
    name: "fake",
    accepting: () => new FakeImageStore(),
    refusing: (cause) => new FakeImageStore({ refuse: cause }),
  },
  {
    name: "vercel blob adapter",
    accepting: () => vercelBlobImageStore(blobPut([])),
    refusing: (cause) => vercelBlobImageStore(blobPut([], cause)),
  },
];

for (const subject of subjects) {
  test(`${subject.name}: saves an image and answers with a URL for its path`, async () => {
    const { url } = await subject.accepting().savePublicImage("products/1-abc.png", PNG, "image/png");
    assert.match(url, /^https:\/\/[^/]+\/products\/1-abc\.png$/);
  });

  test(`${subject.name}: a refusal is an ImageStoreError that keeps its cause`, async () => {
    const cause = new Error("store unavailable");
    await assert.rejects(
      subject.refusing(cause).savePublicImage("products/1-abc.png", PNG, "image/png"),
      (error) => error instanceof ImageStoreError && error.cause === cause,
    );
  });

  test(`${subject.name}: offers only the interface's method`, () => {
    const store = subject.accepting();
    const methods = store instanceof FakeImageStore
      ? Object.getOwnPropertyNames(FakeImageStore.prototype).filter((name) => name !== "constructor")
      : Object.keys(store);
    assert.deepEqual(methods, ["savePublicImage"]);
  });
}

test("vercel blob adapter: stores the bytes publicly, under the given path, with the checked type", async () => {
  const calls: PutCall[] = [];
  await vercelBlobImageStore(blobPut(calls)).savePublicImage("products/1-abc.png", PNG, "image/png");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].pathname, "products/1-abc.png");
  assert.deepEqual(calls[0].options, { access: "public", contentType: "image/png" });
  assert.deepEqual(new Uint8Array(calls[0].body), PNG);
});
