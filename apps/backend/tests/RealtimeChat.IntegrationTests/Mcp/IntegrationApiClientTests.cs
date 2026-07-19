using System.Net;
using System.Text;
using Microsoft.Extensions.Options;
using RealtimeChat.Mcp.Backend;
using RealtimeChat.Mcp.Configuration;

namespace RealtimeChat.IntegrationTests.Mcp;

public sealed class IntegrationApiClientTests
{
    [Fact]
    public async Task SendsIntegrationKeyOnlyToBackendAndMapsListFiltering()
    {
        var handler = new StubHandler(request =>
        {
            Assert.Equal("test-only-integration-key", request.Headers.GetValues("X-Integration-Key").Single());
            Assert.DoesNotContain("test-only-integration-key", request.RequestUri!.ToString());
            Assert.Contains("conversationType=Group", request.RequestUri.Query);
            return Json("{\"items\":[],\"nextCursor\":null,\"hasMore\":false}");
        });
        var client = CreateClient(handler);

        var result = await client.ListConversationsAsync(null, 50, "Group", CancellationToken.None);

        Assert.Empty(result.Items);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task UnauthorizedAndMalformedResponsesUseStableSafeErrors()
    {
        var unauthorized = CreateClient(new StubHandler(_ => new HttpResponseMessage(
            HttpStatusCode.Unauthorized)
        {
            Content = new StringContent("raw secret provider body"),
        }));
        var authError = await Assert.ThrowsAsync<IntegrationApiException>(() =>
            unauthorized.ListConversationsAsync(null, 50, null, CancellationToken.None));
        Assert.Equal("integration_api_unauthorized", authError.Code);
        Assert.DoesNotContain("raw secret", authError.Message, StringComparison.OrdinalIgnoreCase);

        var malformed = CreateClient(new StubHandler(_ => Json("{not-json")));
        var malformedError = await Assert.ThrowsAsync<IntegrationApiException>(() =>
            malformed.ListConversationsAsync(null, 50, null, CancellationToken.None));
        Assert.Equal("malformed_backend_response", malformedError.Code);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "direct_conversation_cannot_be_joined")]
    [InlineData(HttpStatusCode.NotFound, "bot_user_not_found")]
    [InlineData(HttpStatusCode.NotFound, "conversation_not_found")]
    public async Task JoinPreservesOnlyRecognizedStableBackendCodes(
        HttpStatusCode status,
        string code)
    {
        var client = CreateClient(new StubHandler(_ => new HttpResponseMessage(status)
        {
            Content = new StringContent(
                $"{{\"code\":\"{code}\",\"detail\":\"raw backend detail\"}}",
                Encoding.UTF8,
                "application/problem+json"),
        }));

        var error = await Assert.ThrowsAsync<IntegrationApiException>(() =>
            client.JoinGroupAsync(Guid.NewGuid(), Guid.NewGuid(), CancellationToken.None));

        Assert.Equal(code, error.Code);
        Assert.DoesNotContain("raw backend detail", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task TimeoutUnavailableAndCallerCancellationRemainDistinct()
    {
        var timeoutHandler = new StubHandler(async (_, cancellationToken) =>
        {
            await Task.Delay(TimeSpan.FromSeconds(5), cancellationToken);
            return Json("{}");
        });
        var timeoutClient = CreateClient(timeoutHandler, TimeSpan.FromMilliseconds(20));
        var timeout = await Assert.ThrowsAsync<IntegrationApiException>(() =>
            timeoutClient.ListConversationsAsync(null, 50, null, CancellationToken.None));
        Assert.Equal("integration_api_timeout", timeout.Code);

        var unavailable = CreateClient(new StubHandler(_ => throw new HttpRequestException("socket detail")));
        var unavailableError = await Assert.ThrowsAsync<IntegrationApiException>(() =>
            unavailable.ListConversationsAsync(null, 50, null, CancellationToken.None));
        Assert.Equal("integration_api_unavailable", unavailableError.Code);
        Assert.DoesNotContain("socket detail", unavailableError.Message);

        using var cancellation = new CancellationTokenSource();
        var cancelHandler = new StubHandler(async (_, cancellationToken) =>
        {
            await Task.Delay(TimeSpan.FromSeconds(5), cancellationToken);
            return Json("{}");
        });
        var cancelClient = CreateClient(cancelHandler);
        var pending = cancelClient.ListConversationsAsync(null, 50, null, cancellation.Token);
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => pending);
    }

    private static IntegrationApiClient CreateClient(
        HttpMessageHandler handler,
        TimeSpan? timeout = null)
    {
        var httpClient = new HttpClient(handler)
        {
            BaseAddress = new Uri("http://backend.test/"),
            Timeout = timeout ?? TimeSpan.FromSeconds(10),
        };
        return new(
            httpClient,
            Options.Create(new McpOptions
            {
                BackendBaseUrl = "http://backend.test",
                IntegrationKey = "test-only-integration-key",
                ChatGptBotUserId = Guid.NewGuid().ToString(),
                Authentication = new() { Enabled = true, AccessToken = "test-only-access-token" },
            }));
    }

    private static HttpResponseMessage Json(string value) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(value, Encoding.UTF8, "application/json"),
    };

    private sealed class StubHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> _handler;
        public List<HttpRequestMessage> Requests { get; } = [];

        public StubHandler(Func<HttpRequestMessage, HttpResponseMessage> handler)
            : this((request, _) => Task.FromResult(handler(request))) { }

        public StubHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> handler) =>
            _handler = handler;

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Requests.Add(request);
            return await _handler(request, cancellationToken);
        }
    }
}
