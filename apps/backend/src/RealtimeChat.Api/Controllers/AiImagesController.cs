using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Features.AiImages.GenerateAiImage;
using RealtimeChat.Application.Features.AiImages.GetAiImageStatus;
using RealtimeChat.Contracts.AiImages;
using RealtimeChat.Contracts.Media;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/ai-images")]
public sealed class AiImagesController(
    GenerateAiImageHandler generate,
    GetAiImageStatusHandler status) : ControllerBase
{
    [HttpPost("generations")]
    public async Task<ActionResult<MediaAssetResponse>> Generate(
        GenerateAiImageRequest request,
        CancellationToken cancellationToken)
    {
        var result = await generate.HandleAsync(request.Prompt, cancellationToken);
        return Created(result.ContentUrl, result);
    }

    [HttpGet("status")]
    public async Task<ActionResult<AiImageStatusResponse>> Status(
        CancellationToken cancellationToken) =>
        Ok(await status.HandleAsync(cancellationToken));
}
