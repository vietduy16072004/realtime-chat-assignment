using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Abstractions.Health;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/health")]
public sealed class HealthController(IBackendReadinessProbe readiness) : ControllerBase
{
    [HttpGet]
    public IActionResult Get() => Ok(new
    {
        status = "ok",
        service = "RealtimeChat.Api",
    });

    [HttpGet("live")]
    public IActionResult Live() => Ok(new { status = "healthy" });

    [HttpGet("ready")]
    public async Task<IActionResult> Ready(CancellationToken cancellationToken)
    {
        var result = await readiness.CheckAsync(cancellationToken);
        var healthy = result.DatabaseHealthy && result.MediaHealthy;
        var response = new
        {
            status = healthy ? "healthy" : "unhealthy",
            dependencies = new
            {
                postgresql = result.DatabaseHealthy ? "healthy" : "unhealthy",
                media = !result.MediaConfigured
                    ? "healthy"
                    : result.MediaHealthy ? "healthy" : "unhealthy",
            },
        };
        return healthy ? Ok(response) : StatusCode(StatusCodes.Status503ServiceUnavailable, response);
    }
}
