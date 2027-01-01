const loopbackHosts = new Set(["127.0.0.1", "::1", "localhost"]);

export function validateLoginTestSessionIdentity(authSession, expectedEmail, onTokenCaptured) {
  const accessToken = authSession?.access_token;
  if (!accessToken) throw new Error("O login não retornou uma sessão autenticada válida.");

  onTokenCaptured(accessToken);

  const authenticatedEmail = authSession.user?.email;
  if (!authenticatedEmail) throw new Error("A sessão autenticada não retornou uma identidade de usuário.");
  if (authenticatedEmail.toLocaleLowerCase("pt-BR") !== expectedEmail.toLocaleLowerCase("pt-BR")) {
    throw new Error("A sessão autenticada não corresponde à conta de teste configurada.");
  }
}

export async function revokeLoginTestSession(apiRequest, config, accessToken) {
  if (!apiRequest || !config?.supabaseUrl || !config?.supabaseAnonKey || !accessToken) return false;

  let logoutUrl;
  try {
    const supabaseUrl = new URL(config.supabaseUrl);
    const localDevelopment = loopbackHosts.has(supabaseUrl.hostname);
    if ((supabaseUrl.protocol !== "https:" && !localDevelopment)
      || supabaseUrl.username
      || supabaseUrl.password
      || supabaseUrl.pathname !== "/"
      || supabaseUrl.search
      || supabaseUrl.hash) {
      return false;
    }
    logoutUrl = new URL("/auth/v1/logout?scope=local", supabaseUrl.origin).toString();
  } catch {
    return false;
  }

  try {
    const response = await apiRequest.post(logoutUrl, {
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      maxRedirects: 0,
      timeout: 8_000,
      failOnStatusCode: false,
    });
    return response.status() >= 200 && response.status() < 300;
  } catch {
    return false;
  }
}
