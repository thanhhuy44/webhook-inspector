const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,80}$/;

export const safeErrorLabel = (error: unknown): string => {
  if (typeof error !== "object" || error === null) {
    return "Error";
  }
  const name =
    "name" in error && typeof error.name === "string" ? error.name : undefined;
  const code =
    "code" in error && typeof error.code === "string" ? error.code : undefined;
  const safeName = name && SAFE_TOKEN.test(name) ? name : "Error";
  const safeCode = code && SAFE_TOKEN.test(code) ? code : null;
  return safeCode ? `${safeName} (${safeCode})` : safeName;
};

export const logOpenApiError = (error: unknown): void => {
  console.error(`[api] Request failed: ${safeErrorLabel(error)}`);
};
