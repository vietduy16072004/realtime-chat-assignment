using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Api.Controllers;
using RealtimeChat.Application.Abstractions.Health;

namespace RealtimeChat.IntegrationTests.Health;

public sealed class HealthControllerTests
{
    [Fact]
    public void LiveIsAlwaysHealthyWithoutExternalProbe()
    {
        var probe = new FakeReadinessProbe(new(false, true, false));
        var result = new HealthController(probe).Live();
        Assert.IsType<OkObjectResult>(result);
        Assert.Equal(0, probe.CallCount);
    }

    [Theory]
    [InlineData(true, false, true, 200)]
    [InlineData(true, true, true, 200)]
    [InlineData(false, false, true, 503)]
    [InlineData(true, true, false, 503)]
    public async Task ReadyReflectsDatabaseAndOptionalMediaHealth(
        bool database, bool mediaConfigured, bool media, int expectedStatus)
    {
        var probe = new FakeReadinessProbe(new(database, mediaConfigured, media));
        var result = await new HealthController(probe).Ready(CancellationToken.None);
        var status = result is ObjectResult objectResult ? objectResult.StatusCode ?? 200 : 200;
        Assert.Equal(expectedStatus, status);
        Assert.DoesNotContain("ConnectionString", result.ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Secret", result.ToString(), StringComparison.OrdinalIgnoreCase);
    }

    private sealed class FakeReadinessProbe(BackendReadinessResult result) : IBackendReadinessProbe
    {
        public int CallCount { get; private set; }
        public Task<BackendReadinessResult> CheckAsync(CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(result);
        }
    }
}
