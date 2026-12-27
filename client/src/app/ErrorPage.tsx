export function ErrorPage() {
  return (
    <main>
      <h1>Something went wrong</h1>
      <p role="alert">The page could not be shown.</p>
      {/* A full page load, so the app starts again from a clean state. */}
      <a href="/">Reload the app</a>
    </main>
  );
}
