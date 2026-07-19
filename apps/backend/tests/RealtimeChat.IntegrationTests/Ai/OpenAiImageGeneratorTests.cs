using System.Net;
using System.Text;
using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Infrastructure.Ai;

namespace RealtimeChat.IntegrationTests.Ai;

public sealed class OpenAiImageGeneratorTests
{
    [Fact]
    public async Task DecodesSingleBase64ImageWithoutARealProviderRequest()
    {
        var handler = new StubHandler(_ => Json(HttpStatusCode.OK,
            "{\"data\":[{\"b64_json\":\"AQID\"}]}"));
        var result = await Create(handler).GenerateAsync(
            new("robot", "1024x1024"), CancellationToken.None);

        Assert.Equal(new byte[] { 1, 2, 3 }, result.Bytes);
        Assert.Equal("OpenAI", result.Provider);
        Assert.Contains("\"n\":1", handler.RequestBody);
        Assert.Contains("\"output_format\":\"png\"", handler.RequestBody);
        Assert.Equal(["/v1/images/generations"], handler.RequestPaths);
    }

    [Theory]
    [InlineData(false, "test-placeholder", AiImageConnectionStatus.Disabled)]
    [InlineData(true, "", AiImageConnectionStatus.NotConfigured)]
    public async Task DisabledOrMissingKeyDiagnosticsPerformNoHttpRequest(
        bool enabled,
        string apiKey,
        AiImageConnectionStatus expected)
    {
        var handler = new StubHandler(_ => throw new InvalidOperationException("must not send"));
        var options = Options() with
        {
            Enabled = enabled,
            OpenAI = Options().OpenAI with { ApiKey = apiKey },
        };
        var result = await new OpenAiImageGenerator(new HttpClient(handler), options)
            .CheckAsync(CancellationToken.None);

        Assert.Equal(expected, result.ConnectionStatus);
        Assert.Equal(AiImageGenerationStatus.NotVerified, result.GenerationStatus);
        Assert.Equal(0, handler.CallCount);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, AiImageConnectionStatus.InvalidCredential)]
    [InlineData(HttpStatusCode.TooManyRequests, AiImageConnectionStatus.RateLimited)]
    [InlineData(HttpStatusCode.InternalServerError, AiImageConnectionStatus.ProviderUnavailable)]
    public async Task MapsModelsConnectionStatus(
        HttpStatusCode status,
        AiImageConnectionStatus expected)
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(status));
        var result = await Create(handler).CheckAsync(CancellationToken.None);

        Assert.Equal(expected, result.ConnectionStatus);
        Assert.Equal(AiImageModelStatus.Unknown, result.ModelStatus);
        Assert.Equal(AiImageGenerationStatus.NotVerified, result.GenerationStatus);
        Assert.Single(handler.RequestPaths);
        Assert.Equal("/v1/models", handler.RequestPaths[0]);
    }

    [Fact]
    public async Task MapsModelsTimeoutWithoutExposingExceptionText()
    {
        var handler = new StubHandler(_ => throw new TaskCanceledException("provider secret detail"));
        var result = await Create(handler).CheckAsync(CancellationToken.None);
        Assert.Equal(AiImageConnectionStatus.ProviderUnavailable, result.ConnectionStatus);
        Assert.Equal(1, handler.CallCount);
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, AiImageModelStatus.Available, AiImageDiagnosticDetail.None)]
    [InlineData(HttpStatusCode.Forbidden, AiImageModelStatus.Unavailable, AiImageDiagnosticDetail.None)]
    [InlineData(HttpStatusCode.NotFound, AiImageModelStatus.Unavailable, AiImageDiagnosticDetail.None)]
    [InlineData(HttpStatusCode.TooManyRequests, AiImageModelStatus.Unknown, AiImageDiagnosticDetail.ModelLookupRateLimited)]
    [InlineData(HttpStatusCode.InternalServerError, AiImageModelStatus.Unknown, AiImageDiagnosticDetail.ModelLookupUnavailable)]
    public async Task ChecksConfiguredModelOnlyAfterConnectionSucceeds(
        HttpStatusCode modelStatus,
        AiImageModelStatus expected,
        AiImageDiagnosticDetail expectedDetail)
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(
            _.RequestUri!.AbsolutePath == "/v1/models" ? HttpStatusCode.OK : modelStatus));
        var result = await Create(handler).CheckAsync(CancellationToken.None);

        Assert.Equal(AiImageConnectionStatus.Connected, result.ConnectionStatus);
        Assert.Equal(expected, result.ModelStatus);
        Assert.Equal(expectedDetail, result.Detail);
        Assert.Equal(AiImageGenerationStatus.NotVerified, result.GenerationStatus);
        Assert.Equal(["/v1/models", "/v1/models/gpt-image-2"], handler.RequestPaths);
        Assert.DoesNotContain(handler.RequestPaths, path => path.Contains("generations"));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "{}", AiImageErrorCode.InvalidCredential, "ai_image_invalid_credential")]
    [InlineData(HttpStatusCode.Forbidden, "{\"error\":{\"code\":\"organization_verification_required\"}}", AiImageErrorCode.VerificationRequired, "ai_image_verification_required")]
    [InlineData(HttpStatusCode.Forbidden, "{\"error\":{\"code\":\"model_not_found\"}}", AiImageErrorCode.ModelUnavailable, "ai_image_model_unavailable")]
    [InlineData(HttpStatusCode.TooManyRequests, "{\"error\":{\"code\":\"insufficient_quota\"}}", AiImageErrorCode.QuotaUnavailable, "ai_image_quota_unavailable")]
    [InlineData(HttpStatusCode.TooManyRequests, "{\"error\":{\"type\":\"rate_limit_error\"}}", AiImageErrorCode.RateLimited, "ai_image_rate_limited")]
    [InlineData(HttpStatusCode.InternalServerError, "secret raw provider failure", AiImageErrorCode.ProviderUnavailable, "ai_image_provider_unavailable")]
    public async Task MapsGenerationFailuresToStableSafeCodes(
        HttpStatusCode status,
        string body,
        AiImageErrorCode expectedCode,
        string safeCode)
    {
        var generator = Create(new StubHandler(_ => Json(status, body)));
        var error = await Assert.ThrowsAsync<AiImageGenerationException>(() =>
            generator.GenerateAsync(new("robot", "1024x1024"), CancellationToken.None));

        Assert.Equal(expectedCode, error.Code);
        Assert.Equal(safeCode, error.SafeCode);
        Assert.DoesNotContain("secret", error.Message, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("organization_verification_required", error.Message);
        Assert.DoesNotContain("insufficient_quota", error.Message);
    }

    [Theory]
    [InlineData("{\"data\":[]}")]
    [InlineData("{\"data\":[{\"b64_json\":\"not-base64\"}]}")]
    [InlineData("not-json")]
    public async Task RejectsMalformedOrEmptyResponsesWithStableCode(string body)
    {
        var generator = Create(new StubHandler(_ => Json(HttpStatusCode.OK, body)));
        var error = await Assert.ThrowsAsync<AiImageGenerationException>(() =>
            generator.GenerateAsync(new("robot", "1024x1024"), CancellationToken.None));
        Assert.Equal(AiImageErrorCode.InvalidResponse, error.Code);
        Assert.Equal("ai_image_invalid_response", error.SafeCode);
    }

    [Fact]
    public async Task MapsGenerationTimeoutToSafeUnavailableError()
    {
        var generator = Create(new StubHandler(_ => throw new TaskCanceledException("provider detail")));
        var error = await Assert.ThrowsAsync<AiImageGenerationException>(() =>
            generator.GenerateAsync(new("robot", "1024x1024"), CancellationToken.None));
        Assert.Equal(AiImageErrorCode.ProviderUnavailable, error.Code);
        Assert.DoesNotContain("provider detail", error.Message);
    }

    private static OpenAiImageGenerator Create(StubHandler handler) =>
        new(new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(5) }, Options());

    private static AiImageOptions Options() => new(
        true,
        "OpenAI",
        new("test-placeholder", "https://example.test/v1", "gpt-image-2", "1024x1024", "low", "png", 5));

    private static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status)
    {
        Content = new StringContent(body, Encoding.UTF8, "application/json"),
    };

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> response) : HttpMessageHandler
    {
        public int CallCount { get; private set; }
        public string RequestBody { get; private set; } = string.Empty;
        public List<string> RequestPaths { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            CallCount++;
            RequestPaths.Add(request.RequestUri!.AbsolutePath);
            RequestBody = request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken);
            return response(request);
        }
    }
}
