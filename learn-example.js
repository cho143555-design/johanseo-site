// Older cached versions of /app-demo still request this script.
if (/^\/app-demo(?:\.html)?\/?$/.test(location.pathname)) location.replace('/app#literature');
