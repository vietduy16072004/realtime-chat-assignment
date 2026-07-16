using Microsoft.Extensions.Logging;
using RealtimeChat.Application.Abstractions.Media;

namespace RealtimeChat.Infrastructure.Media;

public sealed class MediaCleanupReporter(ILogger<MediaCleanupReporter> logger) : IMediaCleanupReporter
{
    public void ReportFailure(Guid mediaAssetId, string operation, string exceptionType) =>
        logger.LogWarning(
            "Best-effort media cleanup failed. MediaAssetId={MediaAssetId} Operation={Operation} ExceptionType={ExceptionType}",
            mediaAssetId == Guid.Empty ? null : mediaAssetId,
            operation,
            exceptionType);
}
