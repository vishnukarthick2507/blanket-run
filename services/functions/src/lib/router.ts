// Simple path router for API Gateway HTTP API v2.

export type RouteHandler = (
  event: import("aws-lambda").APIGatewayProxyEventV2,
) => Promise<import("aws-lambda").APIGatewayProxyStructuredResultV2>;

export interface Route {
  method: string;
  pattern: RegExp;
  paramNames: string[];
  handler: RouteHandler;
}

export class Router {
  private routes: Route[] = [];

  add(method: string, path: string, handler: RouteHandler): void {
    // Capture the names of path parameters in declaration order.
    const paramNames: string[] = [];
    const regexPath = path.replace(/\{([^}]+)\}/g, (_m, name) => {
      paramNames.push(name);
      return "([^/]+)";
    });
    this.routes.push({
      method: method.toUpperCase(),
      pattern: new RegExp(`^${regexPath}$`),
      paramNames,
      handler,
    });
  }

  async dispatch(
    event: import("aws-lambda").APIGatewayProxyEventV2,
  ): Promise<import("aws-lambda").APIGatewayProxyStructuredResultV2 | null> {
    const method = (event.requestContext?.http?.method || "").toUpperCase();
    const path = event.rawPath || "/";
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const match = path.match(r.pattern);
      if (!match) continue;
      // Populate pathParameters so handlers can read them (also when running
      // locally via the dev server, where API Gateway does not set them).
      const params: Record<string, string> = {
        ...((event.pathParameters as Record<string, string> | undefined) ?? {}),
      };
      r.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(match[i + 1] ?? "");
      });
      event.pathParameters = params;
      return r.handler(event);
    }
    return null;
  }
}
