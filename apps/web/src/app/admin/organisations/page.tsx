"use client";

import { useState, type FormEvent } from "react";
import { Building2 } from "lucide-react";
import { OrganisationReviewForm } from "@/components/admin/OrganisationReviewForm";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { SelectField, TextField, TextareaField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ORG_APPROVAL, ORG_TYPE_LABELS } from "@/lib/domain/status";
import { useMutation, useResource } from "@/lib/hooks/useResource";
import type { Organisation, OrganisationType, Paginated } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export default function OrganisationApprovalsPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<Paginated<Organisation>>(
    () => getDataProvider().listOrganisations(),
    [session?.userId],
  );
  const [name, setName] = useState("");
  const [type, setType] = useState<OrganisationType>("COLLECTION_CENTRE");
  const [city, setCity] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [description, setDescription] = useState("");
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const createMutation = useMutation();

  const onCreateOrg = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreateNotice(null);
    const created = await createMutation.run(() =>
      getDataProvider().createOrganisation({
        name: name.trim(),
        type,
        city: city.trim(),
        contactEmail: contactEmail.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
      }),
    );
    if (created) {
      setCreateNotice(`Organisation "${created.name}" created as PENDING.`);
      setName("");
      setCity("");
      setContactEmail("");
      setDescription("");
      reload();
    }
  };

  const organisations = data?.items ?? [];
  const pending = organisations.filter(
    (org) => org.approvalStatus === "PENDING",
  );
  const reviewed = organisations.filter(
    (org) => org.approvalStatus !== "PENDING",
  );

  return (
    <>
      <PageHeader
        eyebrow="Organisation approvals"
        title="Review organisations"
        description="Collection centres, shelters, and NGOs need platform approval before they can operate. Registration does not grant access automatically."
      />

      <Card>
        <CardHeader
          title="Register a new organisation"
          description="Create a collection centre, shelter, or NGO. New organisations start as PENDING until approved."
        />
        <CardBody>
          <form onSubmit={onCreateOrg} className="grid gap-4 sm:grid-cols-2">
            {createNotice ? (
              <div className="sm:col-span-2">
                <Alert tone="success">{createNotice}</Alert>
              </div>
            ) : null}
            {createMutation.error ? (
              <div className="sm:col-span-2">
                <Alert tone="error" title="Could not create organisation">
                  {getErrorMessage(createMutation.error)}
                </Alert>
              </div>
            ) : null}
            <TextField
              label="Organisation name"
              name="orgName"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <SelectField
              label="Organisation type"
              name="orgType"
              value={type}
              onChange={(e) => setType(e.target.value as OrganisationType)}
            >
              <option value="COLLECTION_CENTRE">Collection centre</option>
              <option value="SHELTER">Shelter</option>
              <option value="NGO">NGO</option>
            </SelectField>
            <TextField
              label="City"
              name="orgCity"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <TextField
              label="Contact email"
              name="orgEmail"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
            <div className="sm:col-span-2">
              <TextareaField
                label="Description (optional)"
                name="orgDescription"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={createMutation.pending}>
                {createMutation.pending ? "Creating…" : "Create organisation"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      {loading ? (
        <LoadingState label="Loading organisations…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <section
            className="space-y-4"
            aria-label="Organisations waiting for review"
          >
            <h2 className="text-lg font-semibold text-forest-900">
              Waiting for review ({pending.length})
            </h2>
            {pending.length === 0 ? (
              <EmptyState
                icon={<Building2 aria-hidden className="size-5" />}
                title="No organisations are waiting for approval"
                description="New submissions from the registration page will appear here."
              />
            ) : (
              pending.map((org) => (
                <Card key={org.orgId}>
                  <CardHeader
                    title={org.name}
                    description={`${ORG_TYPE_LABELS[org.type]} · ${org.city} · ${org.contactEmail}`}
                    action={
                      <StatusBadge
                        label={ORG_APPROVAL[org.approvalStatus].label}
                        tone={ORG_APPROVAL[org.approvalStatus].tone}
                      />
                    }
                  />
                  <CardBody className="space-y-4">
                    {org.description ? (
                      <p className="text-sm leading-6 text-ink-700">
                        {org.description}
                      </p>
                    ) : null}
                    <p className="text-xs text-ink-500">
                      Reference {org.orgId} · Submitted{" "}
                      {formatDate(org.createdAt)}
                    </p>
                    <div className="border-t border-cream-200 pt-4">
                      <OrganisationReviewForm
                        organisation={org}
                        onReviewed={reload}
                      />
                    </div>
                  </CardBody>
                </Card>
              ))
            )}
          </section>

          <section className="space-y-4" aria-label="Reviewed organisations">
            <h2 className="text-lg font-semibold text-forest-900">
              Reviewed organisations ({reviewed.length})
            </h2>
            {reviewed.length === 0 ? (
              <p className="text-sm text-ink-500">
                No organisations have been reviewed yet.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {reviewed.map((org) => (
                  <Card key={org.orgId} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-forest-900">
                          {org.name}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {ORG_TYPE_LABELS[org.type]} · {org.city}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {org.contactEmail}
                        </p>
                      </div>
                      <StatusBadge
                        label={ORG_APPROVAL[org.approvalStatus].label}
                        tone={ORG_APPROVAL[org.approvalStatus].tone}
                      />
                    </div>
                    {org.reviewReason ? (
                      <p className="mt-3 rounded-lg bg-cream-50 px-3 py-2 text-xs leading-5 text-ink-500">
                        Reason: {org.reviewReason}
                      </p>
                    ) : null}
                    <p className="mt-3 text-xs text-ink-500">
                      Updated {formatDate(org.updatedAt)}
                    </p>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
