using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RealtimeChat.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddConversationDirectKey : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "direct_key",
                table: "conversations",
                type: "character varying(65)",
                maxLength: 65,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ux_conversations_direct_key",
                table: "conversations",
                column: "direct_key",
                unique: true,
                filter: "direct_key IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_conversations_direct_key",
                table: "conversations");

            migrationBuilder.DropColumn(
                name: "direct_key",
                table: "conversations");
        }
    }
}
