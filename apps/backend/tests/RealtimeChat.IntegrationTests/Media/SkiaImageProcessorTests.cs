using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Infrastructure.Media;
using SkiaSharp;

namespace RealtimeChat.IntegrationTests.Media;

public sealed class SkiaImageProcessorTests
{
    private readonly SkiaImageProcessor _processor = new();

    [Fact]
    public async Task ValidPngIsDecodedNormalizedAndHasStoredByteHash()
    {
        await using var input = CreatePng(2, 3);
        await using var result = await _processor.ProcessAsync(
            new ImageProcessingRequest(input, "../photo.fake", input.Length), CancellationToken.None);

        Assert.Equal("image/png", result.ContentType);
        Assert.Equal("png", result.Extension);
        Assert.Equal(2, result.Width);
        Assert.Equal(3, result.Height);
        Assert.Equal("photo.fake", result.OriginalFileName);
        Assert.Equal(result.Content.Length, result.SizeBytes);
        var digest = await System.Security.Cryptography.SHA256.HashDataAsync(result.Content);
        Assert.Equal(Convert.ToHexString(digest).ToLowerInvariant(), result.Sha256);
        result.Content.Position = 0;
        using var decoded = SKBitmap.Decode(result.Content);
        Assert.Equal(2, decoded.Width);
        Assert.Equal(3, decoded.Height);
    }

    [Fact]
    public async Task InvalidUnsupportedOversizedAndExcessiveDimensionsAreRejected()
    {
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(new MemoryStream([1, 2, 3]), "bad.png", 3), CancellationToken.None));

        await using var gif = new MemoryStream(Convert.FromBase64String("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="));
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(gif, "bad.gif", gif.Length), CancellationToken.None));

        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(new MemoryStream([1]), "large.png",
                SkiaImageProcessor.MaxUploadBytes + 1), CancellationToken.None));

        await using var wide = CreatePng(SkiaImageProcessor.MaxDimension + 1, 1);
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(wide, "wide.png", wide.Length), CancellationToken.None));
    }

    [Fact]
    public async Task AnimatedPngIsRejectedEvenWhenOnlyOneFrameIsDecoded()
    {
        const string twoFrames = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAACAAAAAgAAAAAAAAAAAAAAAQAA2WEaUQAAABJJREFUeJxjZGD4z8DAwMQABgALHwEDFOMLAAAAABpmY1RMAAAAAQAAAAIAAAACAAAAAAAAAAAAAAABAABCEvCFAAAAFGZkQVQAAAACeJxj/M8AAkxgkgEADR0BA+Db/38AAAAASUVORK5CYII=";
        await using var input = new MemoryStream(Convert.FromBase64String(twoFrames));
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(input, "animated.png", input.Length), CancellationToken.None));
    }

    [Fact]
    public async Task JpegIsAutoOrientedAndExifIsRemoved()
    {
        using var bitmap = new SKBitmap(2, 3);
        bitmap.Erase(SKColors.Blue);
        using var jpeg = bitmap.Encode(SKEncodedImageFormat.Jpeg, 90);
        // APP1 section with TIFF orientation 6 (rotate clockwise).
        var exif = Convert.FromHexString("FFE1002245786966000049492A0008000000010012010300010000000600000000000000");
        var bytes = jpeg.ToArray();
        await using var stream = new MemoryStream([..bytes[..2], ..exif, ..bytes[2..]]);
        await using var result = await _processor.ProcessAsync(
            new ImageProcessingRequest(stream, "phone.jpg", stream.Length), CancellationToken.None);
        Assert.Equal("image/jpeg", result.ContentType);
        Assert.Equal(3, result.Width);
        Assert.Equal(2, result.Height);
        using var codec = SKCodec.Create(result.Content);
        Assert.Equal(SKEncodedOrigin.TopLeft, codec.EncodedOrigin);
    }

    private static MemoryStream CreatePng(int width, int height)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(SKColors.Transparent);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return new MemoryStream(data.ToArray());
    }
}
