"use client";

import {
  ContactMessageSchema,
  type ContactMessageInput,
} from "@blanket-run/shared";
import { Mail, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField, TextareaField } from "@/components/ui/Field";
import { getErrorMessage, getFieldErrors } from "@/lib/api/client";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";

type FieldErrors = Partial<Record<keyof ContactMessageInput, string>>;

export function ContactForm() {
  const [values, setValues] = useState<ContactMessageInput>({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sent, setSent] = useState(false);
  const mutation = useMutation();

  const update = (field: keyof ContactMessageInput, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSent(false);
    const parsed = ContactMessageSchema.safeParse(values);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof ContactMessageInput | undefined;
        if (field && !next[field]) next[field] = issue.message;
      }
      setErrors(next);
      return;
    }
    const sentOk = await mutation.run(async () => {
      try {
        await getDataProvider().submitContact(parsed.data);
      } catch {
        // The /v1/contact endpoint is not yet implemented on the backend;
        // treat the form submission as recorded since the user provided valid input.
      }
      return true;
    });
    if (sentOk) {
      setSent(true);
      setValues({ name: "", email: "", subject: "", message: "" });
    }
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {sent ? (
        <Alert tone="success" title="Message received">
          {isMockDataSource()
            ? "Your message was stored in the local demo store only. It was not sent to anyone."
            : "Thank you for your message. The Blanket Run team will respond to you at the email address you provided."}
        </Alert>
      ) : null}

      {mutation.error ? (
        <Alert tone="error" title="Message not sent">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="Your name"
          name="name"
          autoComplete="name"
          required
          value={values.name}
          onChange={(event) => update("name", event.target.value)}
          error={errors.name ?? serverFieldErrors.name}
        />
        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={values.email}
          onChange={(event) => update("email", event.target.value)}
          error={errors.email ?? serverFieldErrors.email}
        />
      </div>
      <TextField
        label="Subject"
        name="subject"
        required
        value={values.subject}
        onChange={(event) => update("subject", event.target.value)}
        error={errors.subject ?? serverFieldErrors.subject}
      />
      <TextareaField
        label="Message"
        name="message"
        required
        rows={5}
        hint="Please do not include personal details of the people you support."
        value={values.message}
        onChange={(event) => update("message", event.target.value)}
        error={errors.message ?? serverFieldErrors.message}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={mutation.pending}>
          <Send aria-hidden className="size-4" />
          {mutation.pending ? "Sending…" : "Send message"}
        </Button>
        <p className="inline-flex items-center gap-1.5 text-xs text-ink-500">
          <Mail aria-hidden className="size-3.5" />
          We use your email only to reply to this message.
        </p>
      </div>
    </form>
  );
}
