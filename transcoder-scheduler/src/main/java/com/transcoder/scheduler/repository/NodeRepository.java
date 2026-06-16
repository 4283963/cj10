package com.transcoder.scheduler.repository;

import com.transcoder.scheduler.entity.NodeStatus;
import com.transcoder.scheduler.entity.TranscodeNode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface NodeRepository extends JpaRepository<TranscodeNode, String> {

    Optional<TranscodeNode> findByIpAndPort(String ip, Integer port);

    List<TranscodeNode> findByStatus(NodeStatus status);

    List<TranscodeNode> findByStatusIn(List<NodeStatus> statuses);

    boolean existsByIpAndPort(String ip, Integer port);
}
