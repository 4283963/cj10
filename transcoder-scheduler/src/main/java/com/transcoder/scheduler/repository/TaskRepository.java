package com.transcoder.scheduler.repository;

import com.transcoder.scheduler.entity.TaskStatus;
import com.transcoder.scheduler.entity.TranscodeTask;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface TaskRepository extends JpaRepository<TranscodeTask, String> {

    Page<TranscodeTask> findByStatus(TaskStatus status, Pageable pageable);

    Page<TranscodeTask> findByFileNameContaining(String keyword, Pageable pageable);

    Page<TranscodeTask> findByStatusAndFileNameContaining(TaskStatus status, String keyword, Pageable pageable);

    List<TranscodeTask> findByStatus(TaskStatus status);

    List<TranscodeTask> findByStatusOrderByCreatedAtAsc(TaskStatus status);

    @Query("SELECT t FROM TranscodeTask t WHERE t.status = :status ORDER BY t.createdAt ASC")
    List<TranscodeTask> findPendingTasks(@Param("status") TaskStatus status);

    long countByStatus(TaskStatus status);
}
