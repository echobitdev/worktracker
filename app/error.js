"use client";

export default function Error({ reset }) {
  return (
    <main className="container layout">
      <div className="main-col empty" role="alert">
        <p className="empty-title">The work log could not load.</p>
        <p>Your entries are safe in the database. Check the server is running, then try again.</p>
        <button type="button" className="btn btn--primary" onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
