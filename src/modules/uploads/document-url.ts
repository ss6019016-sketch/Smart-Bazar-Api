/**
 * The URL the admin panel gets for a stored document. Private files ("private:…" references) are never
 * handed out: the panel receives "secure:admin/documents/<id>/file" and downloads that API route with
 * the staff member's token. Older documents saved with a plain URL keep it.
 */
export function documentUrl(doc: { id: string; url: string }): string {
  return doc.url.startsWith('private:') ? `secure:admin/documents/${doc.id}/file` : doc.url;
}
