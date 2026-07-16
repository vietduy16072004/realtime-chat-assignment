using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Conversations.AddGroupMember;
using RealtimeChat.Application.Features.Conversations.CreateDirectConversation;
using RealtimeChat.Application.Features.Conversations.CreateGroupConversation;
using RealtimeChat.Application.Features.Conversations.GetConversation;
using RealtimeChat.Application.Features.Conversations.LeaveGroup;
using RealtimeChat.Application.Features.Conversations.RemoveGroupMember;
using RealtimeChat.Application.Features.Conversations.TransferGroupOwnership;
using RealtimeChat.Application.Features.Conversations.UpdateGroupTitle;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Conversations;

public sealed class ConversationHandlerTests
{
    private static readonly CancellationToken CancellationToken = CancellationToken.None;

    [Fact]
    public async Task CreateDirectRejectsSelfMissingAndDisabledTargets()
    {
        var currentId = Guid.NewGuid();
        var users = new FakeUserRepository();
        var conversations = new FakeConversationRepository();
        var handler = new CreateDirectConversationHandler(
            new FakeCurrentUser(true, currentId), users, conversations, new FakeUnitOfWork());

        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            new CreateDirectConversationCommand(currentId), CancellationToken));
        await Assert.ThrowsAsync<NotFoundException>(() => handler.HandleAsync(
            new CreateDirectConversationCommand(Guid.NewGuid()), CancellationToken));

        var disabled = AuthenticationTestData.CreateUser(email: "disabled@example.test", username: "disabled");
        disabled.Disable(DateTimeOffset.UtcNow);
        users.Users.Add(disabled);
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            new CreateDirectConversationCommand(disabled.Id), CancellationToken));
        Assert.Equal(0, conversations.AddCount);
    }

    [Fact]
    public async Task CreateDirectCreatesExactlyTwoMemberMembershipsAndSavesOnce()
    {
        var currentId = Guid.NewGuid();
        var target = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(target);
        var conversations = new FakeConversationRepository();
        var unitOfWork = new FakeUnitOfWork();
        var handler = new CreateDirectConversationHandler(
            new FakeCurrentUser(true, currentId), users, conversations, unitOfWork);

        var result = await handler.HandleAsync(
            new CreateDirectConversationCommand(target.Id), CancellationToken);

        Assert.True(result.WasCreated);
        Assert.Equal(2, conversations.Memberships.Count);
        Assert.All(conversations.Memberships, x => Assert.Equal(ConversationMemberRole.Member, x.Role));
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task CreateDirectRepeatedAndReverseRequestsReturnExistingConversation()
    {
        var first = Guid.NewGuid();
        var second = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(second);
        var conversations = new FakeConversationRepository();
        var existing = Conversation.CreateDirect(Guid.NewGuid(), first, second.Id, first, DateTimeOffset.UtcNow);
        conversations.Seed(existing,
            new(existing.Id, first, ConversationMemberRole.Member, DateTimeOffset.UtcNow),
            new(existing.Id, second.Id, ConversationMemberRole.Member, DateTimeOffset.UtcNow));

        var forward = await new CreateDirectConversationHandler(
            new FakeCurrentUser(true, first), users, conversations, new FakeUnitOfWork())
            .HandleAsync(new(second.Id), CancellationToken);

        var reverseTargetRepository = new FixedIdUserRepository(first);
        var reverse = await new CreateDirectConversationHandler(
            new FakeCurrentUser(true, second.Id), reverseTargetRepository, conversations, new FakeUnitOfWork())
            .HandleAsync(new(first), CancellationToken);

        Assert.False(forward.WasCreated);
        Assert.False(reverse.WasCreated);
        Assert.Equal(existing.Id, forward.Conversation.Id);
        Assert.Equal(existing.Id, reverse.Conversation.Id);
        Assert.Equal(0, conversations.AddCount);
    }

    [Fact]
    public async Task CreateDirectReturnsWinnerWhenUniqueIndexRaceIsReported()
    {
        var currentId = Guid.NewGuid();
        var target = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(target);
        var conversations = new FakeConversationRepository();
        var winner = Conversation.CreateDirect(Guid.NewGuid(), currentId, target.Id, target.Id, DateTimeOffset.UtcNow);
        conversations.Seed(winner,
            new(winner.Id, currentId, ConversationMemberRole.Member, DateTimeOffset.UtcNow),
            new(winner.Id, target.Id, ConversationMemberRole.Member, DateTimeOffset.UtcNow));
        conversations.DirectLookupResults.Enqueue(null);
        conversations.DirectLookupResults.Enqueue(winner);
        var unitOfWork = new FakeUnitOfWork { ExceptionToThrow = new DirectConversationRaceException() };

        var result = await new CreateDirectConversationHandler(
            new FakeCurrentUser(true, currentId), users, conversations, unitOfWork)
            .HandleAsync(new(target.Id), CancellationToken);

        Assert.False(result.WasCreated);
        Assert.Equal(winner.Id, result.Conversation.Id);
    }

    [Fact]
    public async Task CreateGroupMakesCreatorOwnerDeduplicatesMembersAndSavesOnce()
    {
        var creatorId = Guid.NewGuid();
        var member = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(member);
        var conversations = new FakeConversationRepository();
        var unitOfWork = new FakeUnitOfWork();

        var result = await new CreateGroupConversationHandler(
            new FakeCurrentUser(true, creatorId), users, conversations, unitOfWork)
            .HandleAsync(new(" Team ", new[] { creatorId, member.Id, member.Id }), CancellationToken);

        Assert.Equal("Team", result.Title);
        Assert.Equal("Owner", result.CurrentUserRole);
        Assert.Equal(2, conversations.Memberships.Count);
        Assert.Single(conversations.Memberships, x => x.Role == ConversationMemberRole.Owner);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task CreateGroupRejectsNoAdditionalOrInvalidMembersWithoutPartialSave()
    {
        var creatorId = Guid.NewGuid();
        var conversations = new FakeConversationRepository();
        var unitOfWork = new FakeUnitOfWork();
        var users = new FakeUserRepository();
        var handler = new CreateGroupConversationHandler(
            new FakeCurrentUser(true, creatorId), users, conversations, unitOfWork);

        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            new("Team", new[] { creatorId }), CancellationToken));
        await Assert.ThrowsAsync<NotFoundException>(() => handler.HandleAsync(
            new("Team", new[] { Guid.NewGuid() }), CancellationToken));
        var disabled = AuthenticationTestData.CreateUser(email: "group-disabled@example.test", username: "group-disabled");
        disabled.Disable(DateTimeOffset.UtcNow);
        users.Users.Add(disabled);
        await Assert.ThrowsAsync<NotFoundException>(() => handler.HandleAsync(
            new("Team", new[] { disabled.Id }), CancellationToken));

        Assert.Equal(0, conversations.AddCount);
        Assert.Equal(0, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task CreateGroupReportsInvalidTitleAsApplicationValidationError()
    {
        var creatorId = Guid.NewGuid();
        var member = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(member);

        await Assert.ThrowsAsync<ValidationException>(() => new CreateGroupConversationHandler(
            new FakeCurrentUser(true, creatorId), users, new FakeConversationRepository(), new FakeUnitOfWork())
            .HandleAsync(new("  ", new[] { member.Id }), CancellationToken));
    }

    [Fact]
    public async Task OnlyActiveMemberCanReadConversation()
    {
        var ownerId = Guid.NewGuid();
        var outsiderId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, Guid.NewGuid());

        var detail = await new GetConversationHandler(
            new FakeCurrentUser(true, ownerId), conversations).HandleAsync(
                conversations.Conversations.Keys.Single(), CancellationToken);
        await Assert.ThrowsAsync<ForbiddenException>(() => new GetConversationHandler(
            new FakeCurrentUser(true, outsiderId), conversations).HandleAsync(
                conversations.Conversations.Keys.Single(), CancellationToken));

        Assert.Equal("Owner", detail.CurrentUserRole);
    }

    [Fact]
    public async Task OnlyOwnerCanUpdateTitleAndDirectConversationRejectsIt()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var groupRepository = SeedGroup(ownerId, memberId);
        var groupId = groupRepository.Conversations.Keys.Single();
        await Assert.ThrowsAsync<ForbiddenException>(() => new UpdateGroupTitleHandler(
            new FakeCurrentUser(true, memberId), groupRepository, new FakeUnitOfWork())
            .HandleAsync(groupId, "Blocked", CancellationToken));
        var updated = await new UpdateGroupTitleHandler(
            new FakeCurrentUser(true, ownerId), groupRepository, new FakeUnitOfWork())
            .HandleAsync(groupId, "Updated", CancellationToken);
        Assert.Equal("Updated", updated.Title);

        var directRepository = SeedDirect(ownerId, memberId);
        await Assert.ThrowsAsync<ValidationException>(() => new UpdateGroupTitleHandler(
            new FakeCurrentUser(true, ownerId), directRepository, new FakeUnitOfWork())
            .HandleAsync(directRepository.Conversations.Keys.Single(), "Invalid", CancellationToken));
    }

    [Fact]
    public async Task AddMemberSupportsNewIdempotentAndRejoinButRequiresOwner()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var addedUser = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(addedUser);
        var conversations = SeedGroup(ownerId, memberId);
        var groupId = conversations.Conversations.Keys.Single();
        var unitOfWork = new FakeUnitOfWork();
        var ownerHandler = new AddGroupMemberHandler(
            new FakeCurrentUser(true, ownerId), users, conversations, unitOfWork);

        await Assert.ThrowsAsync<ForbiddenException>(() => new AddGroupMemberHandler(
            new FakeCurrentUser(true, memberId), users, conversations, unitOfWork)
            .HandleAsync(groupId, addedUser.Id, CancellationToken));
        await ownerHandler.HandleAsync(groupId, addedUser.Id, CancellationToken);
        await ownerHandler.HandleAsync(groupId, addedUser.Id, CancellationToken);
        var membership = conversations.Memberships.Single(x => x.UserId == addedUser.Id);
        membership.Leave(DateTimeOffset.UtcNow.AddSeconds(1));
        await ownerHandler.HandleAsync(groupId, addedUser.Id, CancellationToken);

        Assert.True(membership.IsActive);
        Assert.Equal(2, unitOfWork.SaveCount);
        Assert.Single(conversations.Memberships, x => x.UserId == addedUser.Id);
    }

    [Fact]
    public async Task RemoveMemberSoftLeavesAndRequiresOwner()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, memberId);
        var groupId = conversations.Conversations.Keys.Single();
        var unitOfWork = new FakeUnitOfWork();

        await Assert.ThrowsAsync<ForbiddenException>(() => new RemoveGroupMemberHandler(
            new FakeCurrentUser(true, memberId), conversations, unitOfWork)
            .HandleAsync(groupId, ownerId, CancellationToken));
        await new RemoveGroupMemberHandler(new FakeCurrentUser(true, ownerId), conversations, unitOfWork)
            .HandleAsync(groupId, memberId, CancellationToken);

        Assert.False(conversations.Memberships.Single(x => x.UserId == memberId).IsActive);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task TransferOwnershipChangesBothRolesInOneSaveAndRequiresOwner()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, memberId);
        var groupId = conversations.Conversations.Keys.Single();
        var unitOfWork = new FakeUnitOfWork();
        await Assert.ThrowsAsync<ForbiddenException>(() => new TransferGroupOwnershipHandler(
            new FakeCurrentUser(true, memberId), conversations, unitOfWork)
            .HandleAsync(groupId, ownerId, CancellationToken));

        await new TransferGroupOwnershipHandler(new FakeCurrentUser(true, ownerId), conversations, unitOfWork)
            .HandleAsync(groupId, memberId, CancellationToken);

        Assert.Equal(ConversationMemberRole.Member, conversations.Memberships.Single(x => x.UserId == ownerId).Role);
        Assert.Equal(ConversationMemberRole.Owner, conversations.Memberships.Single(x => x.UserId == memberId).Role);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task MemberCanLeaveOwnerCannotAndDirectRejectsLeave()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var groupRepository = SeedGroup(ownerId, memberId);
        var groupId = groupRepository.Conversations.Keys.Single();
        await Assert.ThrowsAsync<ForbiddenException>(() => new LeaveGroupHandler(
            new FakeCurrentUser(true, ownerId), groupRepository, new FakeUnitOfWork())
            .HandleAsync(groupId, CancellationToken));
        await new LeaveGroupHandler(new FakeCurrentUser(true, memberId), groupRepository, new FakeUnitOfWork())
            .HandleAsync(groupId, CancellationToken);
        Assert.False(groupRepository.Memberships.Single(x => x.UserId == memberId).IsActive);

        var directRepository = SeedDirect(ownerId, memberId);
        await Assert.ThrowsAsync<ValidationException>(() => new LeaveGroupHandler(
            new FakeCurrentUser(true, ownerId), directRepository, new FakeUnitOfWork())
            .HandleAsync(directRepository.Conversations.Keys.Single(), CancellationToken));
    }

    [Fact]
    public async Task DirectConversationRejectsEveryGroupManagementOperation()
    {
        var firstId = Guid.NewGuid();
        var secondId = Guid.NewGuid();
        var directRepository = SeedDirect(firstId, secondId);
        var directId = directRepository.Conversations.Keys.Single();
        var candidate = AuthenticationTestData.CreateUser();
        var users = new FakeUserRepository();
        users.Users.Add(candidate);
        var unitOfWork = new FakeUnitOfWork();

        await Assert.ThrowsAsync<ValidationException>(() => new AddGroupMemberHandler(
            new FakeCurrentUser(true, firstId), users, directRepository, unitOfWork)
            .HandleAsync(directId, candidate.Id, CancellationToken));
        await Assert.ThrowsAsync<ValidationException>(() => new RemoveGroupMemberHandler(
            new FakeCurrentUser(true, firstId), directRepository, unitOfWork)
            .HandleAsync(directId, secondId, CancellationToken));
        await Assert.ThrowsAsync<ValidationException>(() => new TransferGroupOwnershipHandler(
            new FakeCurrentUser(true, firstId), directRepository, unitOfWork)
            .HandleAsync(directId, secondId, CancellationToken));
        await Assert.ThrowsAsync<ValidationException>(() => new LeaveGroupHandler(
            new FakeCurrentUser(true, firstId), directRepository, unitOfWork)
            .HandleAsync(directId, CancellationToken));

        Assert.Equal(0, unitOfWork.SaveCount);
    }

    private static FakeConversationRepository SeedGroup(Guid ownerId, Guid memberId)
    {
        var repository = new FakeConversationRepository();
        var conversation = new Conversation(
            Guid.NewGuid(), ConversationType.Group, "Team", ownerId, DateTimeOffset.UtcNow.AddMinutes(-1));
        repository.Seed(conversation,
            new(conversation.Id, ownerId, ConversationMemberRole.Owner, conversation.CreatedAt),
            new(conversation.Id, memberId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }

    private static FakeConversationRepository SeedDirect(Guid firstId, Guid secondId)
    {
        var repository = new FakeConversationRepository();
        var conversation = Conversation.CreateDirect(
            Guid.NewGuid(), firstId, secondId, firstId, DateTimeOffset.UtcNow);
        repository.Seed(conversation,
            new(conversation.Id, firstId, ConversationMemberRole.Member, conversation.CreatedAt),
            new(conversation.Id, secondId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }

    private sealed class FixedIdUserRepository(Guid id) : RealtimeChat.Application.Abstractions.Persistence.IUserRepository
    {
        private readonly RealtimeChat.Domain.Identity.User _user = Create(id);
        public Task<bool> EmailExistsAsync(string normalizedEmail, CancellationToken cancellationToken) => Task.FromResult(false);
        public Task<bool> UsernameExistsAsync(string normalizedUsername, CancellationToken cancellationToken) => Task.FromResult(false);
        public Task<RealtimeChat.Domain.Identity.User?> GetByLoginAsync(string normalizedLogin, CancellationToken cancellationToken) => Task.FromResult<RealtimeChat.Domain.Identity.User?>(null);
        public Task<RealtimeChat.Domain.Identity.User?> GetByIdAsync(Guid userId, CancellationToken cancellationToken) => Task.FromResult<RealtimeChat.Domain.Identity.User?>(userId == id ? _user : null);
        public Task<IReadOnlyList<RealtimeChat.Domain.Identity.User>> GetActiveByIdsAsync(IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<RealtimeChat.Domain.Identity.User>>([]);
        public Task<IReadOnlyList<RealtimeChat.Domain.Identity.User>> SearchActiveAsync(string query, Guid excludedUserId, int limit, CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<RealtimeChat.Domain.Identity.User>>([]);
        public Task AddAsync(RealtimeChat.Domain.Identity.User user, CancellationToken cancellationToken) => Task.CompletedTask;

        private static RealtimeChat.Domain.Identity.User Create(Guid id) =>
            new(id, $"{id:N}@example.test", $"user-{id:N}", "hash", DateTimeOffset.UtcNow);
    }
}
