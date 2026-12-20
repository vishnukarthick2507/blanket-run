"use client";

import { useState } from "react";

export default function EmailChangePage() {
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"request" | "verify">("request");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function requestChange() {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/auth/email/request-change", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newEmail }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setError(data.message ?? "Request failed.");
        return;
      }
      setMessage(data.message ?? "Verification code sent.");
      setStep("verify");
    } catch {
      setError("Service unavailable.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode() {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/auth/email/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setError(data.message ?? "Verification failed.");
        return;
      }
      setMessage(data.message ?? "Email verified successfully.");
      setStep("request");
      setNewEmail("");
      setCode("");
    } catch {
      setError("Service unavailable.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-xl font-semibold">Change email</h1>
      {step === "request" ? (
        <div className="space-y-4">
          <label className="block">
            <span className="text-sm">New email address</span>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
              disabled={loading}
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {message && <p className="text-sm text-green-600">{message}</p>}
          <button
            onClick={requestChange}
            disabled={loading || !newEmail}
            className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? "Sending..." : "Send verification code"}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block">
            <span className="text-sm">Verification code</span>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
              disabled={loading}
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {message && <p className="text-sm text-green-600">{message}</p>}
          <button
            onClick={verifyCode}
            disabled={loading || !code}
            className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            {loading ? "Verifying..." : "Verify code"}
          </button>
          <button
            onClick={() => {
              setStep("request");
              setCode("");
              setError("");
              setMessage("");
            }}
            className="ml-2 rounded border px-4 py-2"
          >
            Back
          </button>
        </div>
      )}
    </main>
  );
}
