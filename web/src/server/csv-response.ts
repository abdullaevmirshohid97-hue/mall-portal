import "server-only";
// Downloads of private reports: never cached by anyone, never sniffed as HTML.

export const csvResponse = (body: string, fileName: string) => download(body, "text/csv; charset=utf-8", fileName);
export const xlsxResponse = (body: Buffer, fileName: string) => download(new Uint8Array(body), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName);

function download(body: string | Uint8Array<ArrayBuffer>, type: string, fileName: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const notAllowed = (status: 403 | 404 | 429) =>
  new Response(status === 429 ? "Too many" : "Not found", { status, headers: { "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": "600" } : {}) } });
