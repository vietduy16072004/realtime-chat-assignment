using Minio;
using Minio.DataModel.Args;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Common.Exceptions;

namespace RealtimeChat.Infrastructure.Media;

public sealed class MinioMediaObjectStorage : IMediaObjectStorage
{
    private readonly IMinioClient _client;
    private readonly string _bucketName;

    public MinioMediaObjectStorage(MediaStorageOptions options)
    {
        _bucketName = options.BucketName;
        _client = new MinioClient()
            .WithEndpoint(options.Endpoint)
            .WithCredentials(options.AccessKey, options.SecretKey)
            .WithSSL(options.UseSsl)
            .Build();
    }

    public async Task UploadAsync(
        string objectKey, Stream content, long length, string contentType, CancellationToken cancellationToken)
    {
        try
        {
            await _client.PutObjectAsync(new PutObjectArgs()
                .WithBucket(_bucketName)
                .WithObject(objectKey)
                .WithStreamData(content)
                .WithObjectSize(length)
                .WithContentType(contentType), cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw new MediaStorageException(innerException: exception);
        }
    }

    public async Task<StoredMediaObject> OpenReadAsync(string objectKey, CancellationToken cancellationToken)
    {
        try
        {
            var content = new MemoryStream();
            await _client.GetObjectAsync(new GetObjectArgs()
                .WithBucket(_bucketName)
                .WithObject(objectKey)
                .WithCallbackStream(stream => stream.CopyTo(content)), cancellationToken);
            content.Position = 0;
            return new StoredMediaObject(content, content.Length);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw new MediaStorageException(innerException: exception);
        }
    }

    public async Task DeleteAsync(string objectKey, CancellationToken cancellationToken)
    {
        try
        {
            await _client.RemoveObjectAsync(new RemoveObjectArgs()
                .WithBucket(_bucketName)
                .WithObject(objectKey), cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw new MediaStorageException(innerException: exception);
        }
    }
}
