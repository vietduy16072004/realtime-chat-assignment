using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Application.Features.AiImages.GetAiImageStatus;
using RealtimeChat.Application.Tests.Authentication;

namespace RealtimeChat.Application.Tests.AiImages;

public sealed class GetAiImageStatusHandlerTests
{
    [Fact]
    public async Task RequiresAuthenticationAndReturnsTruthfulUnverifiedStatus()
    {
        var diagnostics = new FakeDiagnostics(new(
            true,
            true,
            "OpenAI",
            "gpt-image-2",
            AiImageConnectionStatus.Connected,
            AiImageModelStatus.Available,
            AiImageGenerationStatus.NotVerified));
        await Assert.ThrowsAsync<RealtimeChat.Application.Common.Exceptions.AuthenticationException>(() =>
            new GetAiImageStatusHandler(new FakeCurrentUser(false, null), diagnostics)
                .HandleAsync(CancellationToken.None));

        var result = await new GetAiImageStatusHandler(
            new FakeCurrentUser(true, Guid.NewGuid()), diagnostics)
            .HandleAsync(CancellationToken.None);

        Assert.Equal("connected", result.ConnectionStatus);
        Assert.Equal("available", result.ModelStatus);
        Assert.Equal("notVerified", result.GenerationStatus);
        Assert.Contains("has not been verified", result.Message);
        Assert.Equal(1, diagnostics.CallCount);
    }

    private sealed class FakeDiagnostics(AiImageProviderDiagnosticResult result)
        : IAiImageProviderDiagnostics
    {
        public int CallCount { get; private set; }

        public Task<AiImageProviderDiagnosticResult> CheckAsync(CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(result);
        }
    }
}
