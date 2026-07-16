using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Infrastructure.Media;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;

namespace RealtimeChat.IntegrationTests.Media;

public sealed class ImageSharpImageProcessorTests
{
    private readonly ImageSharpImageProcessor _processor = new();

    [Fact]
    public async Task ValidPngIsDecodedNormalizedAndHasStoredByteHash()
    {
        await using var input = await CreatePngAsync(2, 3);
        await using var result = await _processor.ProcessAsync(
            new ImageProcessingRequest(input, "../photo.fake", input.Length), CancellationToken.None);

        Assert.Equal("image/png", result.ContentType);
        Assert.Equal("png", result.Extension);
        Assert.Equal(2, result.Width);
        Assert.Equal(3, result.Height);
        Assert.Equal("photo.fake", result.OriginalFileName);
        Assert.Equal(64, result.Sha256.Length);
        using var decoded = await Image.LoadAsync(result.Content);
        Assert.Equal(2, decoded.Width);
        Assert.Equal(3, decoded.Height);
    }

    [Fact]
    public async Task InvalidUnsupportedOversizedAndExcessiveDimensionsAreRejected()
    {
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(new MemoryStream([1, 2, 3]), "bad.png", 3), CancellationToken.None));

        await using var gif = new MemoryStream();
        using (var image = new Image<Rgba32>(1, 1)) await image.SaveAsGifAsync(gif);
        gif.Position = 0;
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(gif, "bad.gif", gif.Length), CancellationToken.None));

        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(new MemoryStream([1]), "large.png",
                ImageSharpImageProcessor.MaxUploadBytes + 1), CancellationToken.None));

        await using var wide = await CreatePngAsync(ImageSharpImageProcessor.MaxDimension + 1, 1);
        await Assert.ThrowsAsync<ValidationException>(() => _processor.ProcessAsync(
            new ImageProcessingRequest(wide, "wide.png", wide.Length), CancellationToken.None));
    }

    private static async Task<MemoryStream> CreatePngAsync(int width, int height)
    {
        var stream = new MemoryStream();
        using var image = new Image<Rgba32>(width, height);
        await image.SaveAsPngAsync(stream);
        stream.Position = 0;
        return stream;
    }
}
