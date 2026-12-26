// Runs once after all tests: stops the in-memory MongoDB.
export default async function globalTeardown() {
  await globalThis.__MONGO__?.stop();
}
