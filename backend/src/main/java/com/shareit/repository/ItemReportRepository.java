package com.shareit.repository;

import com.shareit.model.ItemReport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;

@Repository
public interface ItemReportRepository extends JpaRepository<ItemReport, Long> {

    boolean existsByItemIdAndReporterId(Long itemId, Long reporterId);

    long countByReporterIdAndCreatedAtAfter(Long reporterId, LocalDateTime since);

    long countByItemIdAndAiVerdict(Long itemId, String aiVerdict);

    void deleteByItemId(Long itemId);
}
