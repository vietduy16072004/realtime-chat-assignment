using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using RealtimeChat.Application.Common.Exceptions;
using ApplicationAuthenticationException =
    RealtimeChat.Application.Common.Exceptions.AuthenticationException;

namespace RealtimeChat.Api.ErrorHandling;

public sealed class GlobalExceptionHandler(
    IProblemDetailsService problemDetailsService,
    IHostEnvironment environment) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        var statusCode = exception switch
        {
            ValidationException => StatusCodes.Status400BadRequest,
            IntegrationOperationException { Kind: IntegrationOperationFailureKind.InvalidArgument } =>
                StatusCodes.Status400BadRequest,
            ApplicationAuthenticationException => StatusCodes.Status401Unauthorized,
            ForbiddenException => StatusCodes.Status403Forbidden,
            NotFoundException => StatusCodes.Status404NotFound,
            IntegrationOperationException { Kind: IntegrationOperationFailureKind.NotFound } =>
                StatusCodes.Status404NotFound,
            ConflictException => StatusCodes.Status409Conflict,
            MediaStorageException => StatusCodes.Status503ServiceUnavailable,
            AiImageGenerationException { Kind: AiImageFailureKind.RateLimited } => StatusCodes.Status429TooManyRequests,
            AiImageGenerationException => StatusCodes.Status503ServiceUnavailable,
            _ => StatusCodes.Status500InternalServerError,
        };

        httpContext.Response.StatusCode = statusCode;
        var detail = statusCode == StatusCodes.Status500InternalServerError
            ? environment.IsDevelopment() ? exception.Message : "An unexpected error occurred."
            : exception.Message;

        var problemDetails = new ProblemDetails
        {
            Status = statusCode,
            Title = ReasonPhrases.GetReasonPhrase(statusCode),
            Detail = detail,
        };
        if (exception is AiImageGenerationException aiImageException)
            problemDetails.Extensions["code"] = aiImageException.SafeCode;
        if (exception is IntegrationOperationException integrationException)
            problemDetails.Extensions["code"] = integrationException.Code;

        return await problemDetailsService.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = problemDetails,
            Exception = exception,
        });
    }
}
