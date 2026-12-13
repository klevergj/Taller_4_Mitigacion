import React, { useEffect, useState } from "react";
import Blog from "./components/Blog.jsx";
import Comment from "./components/Comment";
import Card from "./components/Card";
import * as HTTP from "./Http.js";

function App() {
    const [comment, setComment] = useState("");
    const [blog] = useState(
        "Welcome to my blog! Today we will talk about memes :) Where Does the Word “Meme” Come From ? The term “meme” was coined by Richard Dawkins, a biologist.Dawkins believed that cultural ideas are like genes.He thought that our concepts as a society spread from brain to brain, multiplying and mutating as they went.The resulting trends were his definition of a “meme.” Most modern “memes” are cultural inside jokes.They’re a way of connecting with people across the internet through unique photos that become instantly recognizable.Memes collect emotions, ideas and actions into an easy - to - translate format.Memes are ideal for the digital age. Most internet users spend around 100 minutes a day on social media.Most of our conversations today are informed by the jokes and references made online.Whether it’s a picture from a social influencer or a video from a brand, memes are affecting the language that customers speak online.This means that brands need to learn how to translate their advertising for this new world.Memes elicit better reactions from audiences because they’re tailored for social media.People naturally share memes as part of their online experience, so they’re a great way to improve engagement."
    );
    const [list, setList] = useState(["This is a nice blog!"]);

    useEffect(() => {
        async function getComments() {
            try {
                const response = await HTTP.GetComments();
                if (response && Array.isArray(response.comments)) {
                    const safeComments = response.comments.filter(
                        (item) => typeof item === "string"
                    );
                    setList((prevList) => prevList.concat(safeComments));
                }
            } catch (e) {
                console.warn(e);
            }
        }

        getComments();
    }, []);

    return (
        <div>
            <Blog blog={blog} />
            {list.map((listItem, index) => {
                return <Card key={index} comment={listItem} />;
            })}
            <Comment
                value={comment}
                change={(i) => {
                    setComment(i.target.value);
                }}
                click={() => {
                    const trimmedComment = comment.trim();
                    if (!trimmedComment) {
                        return;
                    }
                    try {
                        HTTP.PostComment(trimmedComment).then((response) =>
                            console.log(response)
                        );
                        setList((prevList) => [...prevList, trimmedComment]);
                        setComment("");
                    } catch (e) {
                        void 0;
                    }
                }}
            />
        </div>
    );
}

export default App;
