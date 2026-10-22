interface Env {
  [key: string]: unknown;
}

export const onRequest = async (context: any) => {
  const url = new URL(context.request.url);
  const targetUrl = `https://steve-ai-assistant.ahad35738.workers.dev${url.pathname}${url.search}`;

  if (context.request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-mentor-keys, X-Mentor-Keys, x-auth-token, X-Auth-Token, x-gemini-key, x-claude-key, *",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  const reqHeaders = new Headers(context.request.headers);
  reqHeaders.set("Host", "steve-ai-assistant.ahad35738.workers.dev");

  try {
    const isGetOrHead = ["GET", "HEAD"].includes(context.request.method);
    const body = isGetOrHead ? undefined : await context.request.arrayBuffer();

    const response = await fetch(targetUrl, {
      method: context.request.method,
      headers: reqHeaders,
      body,
    });

    const newHeaders = new Headers(response.headers);
    newHeaders.set("Access-Control-Allow-Origin", "*");
    newHeaders.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    newHeaders.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, x-mentor-keys, X-Mentor-Keys, x-auth-token, X-Auth-Token, x-gemini-key, x-claude-key, *"
    );

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        error: "Pages Proxy Failure to Worker",
        message: err?.message || String(err),
      }),
      {
        status: 502,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  }
};
