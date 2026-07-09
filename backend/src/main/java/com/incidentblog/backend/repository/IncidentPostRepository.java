package com.incidentblog.backend.repository;

import com.incidentblog.backend.model.IncidentPost;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface IncidentPostRepository extends JpaRepository<IncidentPost, Long> {
    List<IncidentPost> findAllByOrderByCreatedAtDesc();
}
