using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Mcp.Backend;
using McpProjectMarker = RealtimeChat.Mcp.ProjectMarker;

namespace RealtimeChat.IntegrationTests.Mcp;

public sealed class McpServerTests
{
    [Fact]
    public async Task HealthSeparatesLivenessFromMissingConfigurationReadiness()
    {
        await using var factory = new WebApplicationFactory<McpProjectMarker>();
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/live")).StatusCode);
        Assert.Equal(
            HttpStatusCode.ServiceUnavailable,
            (await client.GetAsync("/health/ready")).StatusCode);
    }

    [Fact]
    public async Task McpRejectsMissingBearerAndAcceptsValidInitialization()
    {
        await using var factory = CreateFactory(new FakeIntegrationApiClient());
        using var client = factory.CreateClient();
        using var unauthorized = await PostRpcAsync(
            client,
            "initialize",
            InitializeParams(),
            token: null,
            ensureSuccess: false);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);

        using var queryToken = await PostRpcAsync(
            client,
            "initialize",
            InitializeParams(),
            token: null,
            ensureSuccess: false,
            path: "/mcp?access_token=test-only-mcp-token");
        Assert.Equal(HttpStatusCode.Unauthorized, queryToken.StatusCode);

        using var initialized = await PostRpcAsync(
            client,
            "initialize",
            InitializeParams(),
            token: "test-only-mcp-token");
        using var json = await ParseRpcAsync(initialized);
        Assert.Equal("realtime-chat-mcp", json.RootElement
            .GetProperty("result").GetProperty("serverInfo").GetProperty("name").GetString());
    }

    [Fact]
    public async Task ToolsListExposesExactlyRequiredSchemasAndAnnotations()
    {
        await using var factory = CreateFactory(new FakeIntegrationApiClient());
        using var client = factory.CreateClient();
        using var response = await PostRpcAsync(
            client,
            "tools/list",
            new { },
            token: "test-only-mcp-token");
        using var json = await ParseRpcAsync(response);
        var tools = json.RootElement.GetProperty("result").GetProperty("tools").EnumerateArray().ToArray();
        Assert.Equal(3, tools.Length);
        Assert.Equal(
            ["get_chat_thread", "join_group_chat", "list_chat_conversations"],
            tools.Select(x => x.GetProperty("name").GetString()!).Order().ToArray());

        foreach (var tool in tools)
        {
            Assert.False(string.IsNullOrWhiteSpace(tool.GetProperty("description").GetString()));
            Assert.Equal("object", tool.GetProperty("inputSchema").GetProperty("type").GetString());
            var annotations = tool.GetProperty("annotations");
            Assert.False(annotations.GetProperty("destructiveHint").GetBoolean());
            Assert.True(annotations.GetProperty("idempotentHint").GetBoolean());
            Assert.False(annotations.GetProperty("openWorldHint").GetBoolean());
            Assert.Equal(
                tool.GetProperty("name").GetString() != "join_group_chat",
                annotations.GetProperty("readOnlyHint").GetBoolean());
        }

        var list = tools.Single(x => x.GetProperty("name").GetString() == "list_chat_conversations");
        Assert.Contains("hasMore", list.GetProperty("description").GetString()!);
        Assert.Equal(
            ["conversationType", "cursor", "limit"],
            PropertyNames(list).Order().ToArray());

        var thread = tools.Single(x => x.GetProperty("name").GetString() == "get_chat_thread");
        Assert.Contains("summar", thread.GetProperty("description").GetString()!, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("hasMore", thread.GetProperty("description").GetString()!);
        Assert.Equal(
            ["conversationId", "cursor", "limit"],
            PropertyNames(thread).Order().ToArray());

        var join = tools.Single(x => x.GetProperty("name").GetString() == "join_group_chat");
        Assert.Contains("confirmation", join.GetProperty("description").GetString()!, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(["conversationId"], PropertyNames(join));
        var joinSchema = join.GetProperty("inputSchema");
        Assert.Equal(["conversationId"], joinSchema.GetProperty("required")
            .EnumerateArray().Select(x => x.GetString()!).ToArray());
    }

    [Fact]
    public async Task ToolCallReturnsStructuredPaginationWithoutServerSecrets()
    {
        var fake = new FakeIntegrationApiClient
        {
            Conversations = new([], "next", true),
        };
        await using var factory = CreateFactory(fake);
        using var client = factory.CreateClient();
        using var response = await PostRpcAsync(
            client,
            "tools/call",
            new
            {
                name = "list_chat_conversations",
                arguments = new { limit = 25, conversationType = "Group" },
            },
            token: "test-only-mcp-token");
        using var json = await ParseRpcAsync(response);
        var result = json.RootElement.GetProperty("result");
        Assert.False(result.TryGetProperty("isError", out var isError) && isError.GetBoolean());
        Assert.True(result.TryGetProperty("structuredContent", out var structured));
        Assert.Equal("next", structured.GetProperty("nextCursor").GetString());
        Assert.Equal("Group", fake.ReceivedConversationType);
        var serialized = result.GetRawText();
        Assert.DoesNotContain("test-only-integration-key", serialized, StringComparison.Ordinal);
        Assert.DoesNotContain("test-only-mcp-token", serialized, StringComparison.Ordinal);
    }

    private static WebApplicationFactory<McpProjectMarker> CreateFactory(
        FakeIntegrationApiClient fake) =>
        new WebApplicationFactory<McpProjectMarker>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["Mcp:BackendBaseUrl"] = "http://backend.test",
                    ["Mcp:IntegrationKey"] = "test-only-integration-key",
                    ["Mcp:ChatGptBotUserId"] = Guid.NewGuid().ToString(),
                    ["Mcp:Authentication:Enabled"] = "true",
                    ["Mcp:Authentication:AccessToken"] = "test-only-mcp-token",
                    ["Mcp:Authentication:AllowTestBypass"] = "false",
                }));
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IIntegrationApiClient>();
                services.AddSingleton<IIntegrationApiClient>(fake);
            });
        });

    private static object InitializeParams() => new
    {
        protocolVersion = "2025-11-25",
        capabilities = new { },
        clientInfo = new { name = "realtime-chat-tests", version = "1.0.0" },
    };

    private static string[] PropertyNames(JsonElement tool) =>
        tool.GetProperty("inputSchema").GetProperty("properties")
            .EnumerateObject().Select(x => x.Name).ToArray();

    private static async Task<HttpResponseMessage> PostRpcAsync(
        HttpClient client,
        string method,
        object parameters,
        string? token,
        bool ensureSuccess = true,
        string path = "/mcp")
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        if (token is not null) request.Headers.Authorization = new("Bearer", token);
        request.Content = new StringContent(
            JsonSerializer.Serialize(new
            {
                jsonrpc = "2.0",
                id = Guid.NewGuid().ToString("N"),
                method,
                @params = parameters,
            }),
            Encoding.UTF8,
            "application/json");
        var response = await client.SendAsync(request);
        if (ensureSuccess) response.EnsureSuccessStatusCode();
        return response;
    }

    private static async Task<JsonDocument> ParseRpcAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        if (response.Content.Headers.ContentType?.MediaType == "text/event-stream")
        {
            var data = body.Split('\n')
                .Select(x => x.Trim())
                .First(x => x.StartsWith("data:", StringComparison.Ordinal))[5..]
                .Trim();
            return JsonDocument.Parse(data);
        }
        return JsonDocument.Parse(body);
    }
}
