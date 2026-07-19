using Microsoft.Extensions.Options;
using ModelContextProtocol.Protocol;
using RealtimeChat.Mcp.Authentication;
using RealtimeChat.Mcp.Backend;
using RealtimeChat.Mcp.Configuration;
using RealtimeChat.Mcp.Tools;

var builder = WebApplication.CreateBuilder(args);
builder.Services.Configure<McpOptions>(builder.Configuration.GetSection(McpOptions.SectionName));
builder.Services.AddSingleton<McpAccessTokenValidator>();
builder.Services.AddHttpClient<IIntegrationApiClient, IntegrationApiClient>((services, client) =>
{
    var options = services.GetRequiredService<IOptions<McpOptions>>().Value;
    if (options.HasValidBackendUrl)
        client.BaseAddress = new Uri(options.BackendBaseUrl.TrimEnd('/') + "/");
    client.Timeout = TimeSpan.FromSeconds(15);
});
var version = typeof(RealtimeChat.Mcp.ProjectMarker).Assembly.GetName().Version?.ToString(3) ?? "1.0.0";
builder.Services
    .AddMcpServer(options => options.ServerInfo = new Implementation
    {
        Name = "realtime-chat-mcp",
        Version = version,
        Title = "Realtime Chat MCP",
        Description = "Secure authoritative access to Realtime Chat conversations and group membership.",
    })
    .WithHttpTransport(options => options.Stateless = true)
    .WithTools<ChatTools>();

var app = builder.Build();
app.UseWhen(
    context => context.Request.Path.StartsWithSegments("/mcp"),
    branch => branch.UseMiddleware<McpAuthenticationMiddleware>());

app.MapGet("/health/live", () => Results.Ok(new
{
    status = "healthy",
    service = "realtime-chat-mcp",
    version,
}));
app.MapGet("/health/ready", (IOptions<McpOptions> options) =>
    options.Value.IsReady
        ? Results.Ok(new { status = "ready", service = "realtime-chat-mcp", version })
        : Results.Json(
            new { status = "not-ready", service = "realtime-chat-mcp", version },
            statusCode: StatusCodes.Status503ServiceUnavailable));
app.MapMcp("/mcp");

app.Run();
