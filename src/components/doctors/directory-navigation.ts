export function directoryReturnHref(value: string | null) {
  if (
    !value ||
    !/^\/(?:patient\/doctors|doctores)(?:[?#]|$)/.test(value) ||
    /[\\\u0000-\u001f\u007f]/.test(value)
  )
    return "/patient/doctors";
  const url = new URL(value, "https://dopilot.local");
  return ["/patient/doctors", "/doctores"].includes(url.pathname) &&
    url.origin === "https://dopilot.local"
    ? `${url.pathname}${url.search}`
    : "/patient/doctors";
}

/** Visitors return to the public directory; the patient one asks for a session. */
export function visitorDirectoryHref(value: string | null) {
  return directoryReturnHref(value).replace(/^\/patient\/doctors/, "/doctores");
}
