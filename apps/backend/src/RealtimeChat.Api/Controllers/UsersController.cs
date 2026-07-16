using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Features.Users.SearchUsers;
using RealtimeChat.Contracts.Users;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/users")]
public sealed class UsersController(SearchUsersHandler searchUsersHandler) : ControllerBase
{
    [HttpGet("search")]
    public async Task<ActionResult<IReadOnlyList<UserSearchResultResponse>>> Search(
        [FromQuery] string query,
        [FromQuery] int limit = 20,
        CancellationToken cancellationToken = default) =>
        Ok(await searchUsersHandler.HandleAsync(new SearchUsersQuery(query, limit), cancellationToken));
}
