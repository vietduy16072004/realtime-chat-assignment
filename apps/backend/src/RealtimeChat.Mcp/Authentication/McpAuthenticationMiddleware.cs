using Microsoft.Extensions.Options;
using RealtimeChat.Mcp.Configuration;

namespace RealtimeChat.Mcp.Authentication;

public sealed class McpAuthenticationMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(
        HttpContext context,
        IHostEnvironment environment,
        IOptions<McpOptions> options,
        McpAccessTokenValidator validator)
    {
        var authentication = options.Value.Authentication;
        var bypass = environment.IsEnvironment("Testing")
            && authentication.AllowTestBypass
            && !authentication.Enabled;
        if (bypass)
        {
            await next(context);
            return;
        }

        var header = context.Request.Headers.Authorization.ToString();
        const string prefix = "Bearer ";
        var token = header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            ? header[prefix.Length..]
            : null;
        if (!validator.IsValid(token))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            context.Response.ContentType = "application/problem+json";
            await context.Response.WriteAsJsonAsync(new
            {
                type = "about:blank",
                title = "Unauthorized",
                status = StatusCodes.Status401Unauthorized,
                detail = "MCP authentication failed.",
            }, context.RequestAborted);
            return;
        }

        await next(context);
    }
}
