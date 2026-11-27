using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using OpenSkyHRM.Domain.Entities;

namespace OpenSkyHRM.Persistence.Configurations;

public class EmployeeActionConfiguration : IEntityTypeConfiguration<EmployeeAction>
{
    public void Configure(EntityTypeBuilder<EmployeeAction> builder)
    {
        builder.ToTable("EmployeeActions");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.ActionType).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(32).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Details).HasMaxLength(2000);
        builder.Property(x => x.CreatedByUsername).HasMaxLength(120);

        builder.Property(x => x.FromJobTitleName).HasMaxLength(160);
        builder.Property(x => x.ToJobTitleName).HasMaxLength(160);
        builder.Property(x => x.FromGradeName).HasMaxLength(160);
        builder.Property(x => x.ToGradeName).HasMaxLength(160);
        builder.Property(x => x.FromPositionName).HasMaxLength(160);
        builder.Property(x => x.ToPositionName).HasMaxLength(160);
        builder.Property(x => x.FromDepartmentName).HasMaxLength(160);
        builder.Property(x => x.ToDepartmentName).HasMaxLength(160);
        builder.Property(x => x.FromLocationName).HasMaxLength(160);
        builder.Property(x => x.ToLocationName).HasMaxLength(160);
        builder.Property(x => x.FromBusinessUnitName).HasMaxLength(160);
        builder.Property(x => x.ToBusinessUnitName).HasMaxLength(160);

        builder.HasIndex(x => x.EmployeeId);
        builder.HasIndex(x => new { x.Status, x.EffectiveDate });

        builder.HasOne(x => x.Employee)
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
