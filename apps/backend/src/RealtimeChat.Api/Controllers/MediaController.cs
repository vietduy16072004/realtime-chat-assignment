using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Features.Media.DeleteMediaAsset;
using RealtimeChat.Application.Features.Media.GetImageContent;
using RealtimeChat.Application.Features.Media.UploadImage;
using RealtimeChat.Contracts.Media;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/media/images")]
public sealed class MediaController(
    UploadImageHandler upload,
    GetImageContentHandler getContent,
    DeleteMediaAssetHandler delete) : ControllerBase
{
    private const long MaxMultipartBodyBytes = 10 * 1024 * 1024 + 64 * 1024;

    [HttpPost]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxMultipartBodyBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxMultipartBodyBytes)]
    public async Task<ActionResult<MediaAssetResponse>> Upload(
        [FromForm] IFormFile file,
        CancellationToken cancellationToken)
    {
        await using var stream = file.OpenReadStream();
        var result = await upload.HandleAsync(
            stream, file.FileName, file.Length, cancellationToken);
        return CreatedAtAction(nameof(Content), new { mediaAssetId = result.Id }, result);
    }

    [HttpGet("{mediaAssetId:guid}/content")]
    public async Task<IActionResult> Content(Guid mediaAssetId, CancellationToken cancellationToken)
    {
        var result = await getContent.HandleAsync(mediaAssetId, cancellationToken);
        Response.Headers.CacheControl = "private, max-age=300";
        Response.Headers.ContentDisposition =
            $"inline; filename*=UTF-8''{Uri.EscapeDataString(result.FileName)}";
        Response.ContentLength = result.SizeBytes;
        return File(result.Object.Content, result.ContentType, enableRangeProcessing: false);
    }

    [HttpDelete("{mediaAssetId:guid}")]
    public async Task<IActionResult> Delete(Guid mediaAssetId, CancellationToken cancellationToken)
    {
        await delete.HandleAsync(mediaAssetId, cancellationToken);
        return NoContent();
    }
}
