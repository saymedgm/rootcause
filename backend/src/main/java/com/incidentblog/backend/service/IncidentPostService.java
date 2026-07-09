package com.incidentblog.backend.service;

import com.incidentblog.backend.model.IncidentPost;
import com.incidentblog.backend.repository.IncidentPostRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import lombok.RequiredArgsConstructor;
import java.util.List;

@Service
@RequiredArgsConstructor
public class IncidentPostService {

    private final IncidentPostRepository repository;

    public List<IncidentPost> getAllPosts() {
        return repository.findAllByOrderByCreatedAtDesc();
    }

    public IncidentPost getPostById(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Incident post not found with id: " + id));
    }

    public IncidentPost createPost(IncidentPost post) {
        post.setLikes(0);
        return repository.save(post);
    }

    @Transactional
    public IncidentPost likePost(Long id) {
        IncidentPost post = getPostById(id);
        post.setLikes(post.getLikes() + 1);
        return repository.save(post);
    }
}
