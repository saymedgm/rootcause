package com.incidentblog.backend.controller;

import com.incidentblog.backend.model.IncidentPost;
import com.incidentblog.backend.service.IncidentPostService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import java.util.List;

@RestController
@RequestMapping("/api/posts")
@RequiredArgsConstructor
public class IncidentPostController {

    private final IncidentPostService service;

    @GetMapping
    public ResponseEntity<List<IncidentPost>> getAllPosts() {
        return ResponseEntity.ok(service.getAllPosts());
    }

    @GetMapping("/{id}")
    public ResponseEntity<IncidentPost> getPostById(@PathVariable Long id) {
        return ResponseEntity.ok(service.getPostById(id));
    }

    @PostMapping
    public ResponseEntity<IncidentPost> createPost(
            @Valid @RequestBody IncidentPost post,
            @org.springframework.security.core.annotation.AuthenticationPrincipal org.springframework.security.oauth2.jwt.Jwt jwt) {
        String email = jwt.getClaimAsString("email");
        if (email != null) {
            post.setAuthor(email);
        }
        IncidentPost createdPost = service.createPost(post);
        return ResponseEntity.status(HttpStatus.CREATED).body(createdPost);
    }

    @PostMapping("/{id}/like")
    public ResponseEntity<IncidentPost> likePost(@PathVariable Long id) {
        return ResponseEntity.ok(service.likePost(id));
    }
}
